import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import {
  dictionaryEntrySchema,
  dictionaryResponseSchema,
  type DictionaryEntry,
  type DictionaryResponse,
} from "../src/dictionary.ts";
import {
  sentenceWordIds,
  tokens,
  type Query,
  type TextRange,
} from "../src/help.ts";
import { boundedJson, fail, headers } from "./http.ts";

export const MAX_QUERY_LENGTH = 64;
export const MAX_RESULTS = 20;
const MAX_SHARD_CACHE = 16;
const MAX_SHARD_GZ_BYTES = 4 * 1024 * 1024;
const MAX_SHARD_RAW_BYTES = 16 * 1024 * 1024;
const MAX_PARAGRAPH_WORDS = 24;
const MAX_COMPOUND_QUERIES = 48;
const MAX_CANDIDATE_ENTRIES = 4;
const MAX_CANDIDATE_SENSES = 4;
const MAX_CANDIDATE_BYTES = 32 * 1024;

const entryIdSchema = z.string().regex(/^de_[0-9a-f]{16}$/);
const senseIdSchema = z.string().regex(/^ds_[0-9a-f]{16}$/);
const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);
const relativeShardPathSchema = z
  .string()
  .regex(/^[ef]\/[0-9a-f]{2}\.json\.gz$/);

export const posSchema = dictionaryEntrySchema.shape.pos;
const genderSchema = z.enum(["m", "f", "n"]);

export { dictionaryEntrySchema, dictionaryResponseSchema };
export type { DictionaryEntry, DictionaryResponse };

const manifestSchema = z.object({
  schemaVersion: z.literal(1),
  datasetVersion: z.string().min(1).max(120),
  sourceUrl: z.string().url(),
  sourceDumpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sourceExtractedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sourceSha256: sha256Schema,
  license: z.string().min(1).max(64),
  licenseUrl: z.string().url(),
  attribution: z.string().min(1).max(400),
  entryShards: z
    .array(
      z.object({
        file: relativeShardPathSchema,
        sha256: sha256Schema,
        bytes: z.int().positive().max(MAX_SHARD_GZ_BYTES),
      }),
    )
    .min(1)
    .max(256),
  formShards: z
    .array(
      z.object({
        file: relativeShardPathSchema,
        maxKey: z.string().min(1).max(120),
        sha256: sha256Schema,
        bytes: z.int().positive().max(MAX_SHARD_GZ_BYTES),
      }),
    )
    .min(1)
    .max(256),
});

const rawEntrySchema = z.strictObject({
  w: z.string().min(1).max(120),
  p: posSchema,
  g: z.array(genderSchema).max(3).optional(),
  pl: z.array(z.string().min(1).max(120)).max(3).optional(),
  s: z
    .array(
      z.strictObject({
        i: senseIdSchema,
        g: z.string().min(1).max(220),
      }),
    )
    .min(1)
    .max(8),
});

const rawFormShardSchema = z.strictObject({
  d: z.record(z.string(), z.array(entryIdSchema)),
  f: z.record(z.string(), z.array(entryIdSchema)),
});

const rawEntryShardSchema = z.record(entryIdSchema, rawEntrySchema);

type Manifest = z.infer<typeof manifestSchema>;
type FormShard = z.infer<typeof rawFormShardSchema>;
type EntryShard = z.infer<typeof rawEntryShardSchema>;

const FORBIDDEN_QUERY_CHARS =
  /[\s\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069<>\/\\]/;
const HAS_LETTER = /\p{L}/u;

const wordRequestSchema = z.strictObject({
  word: z.string().min(1).max(MAX_QUERY_LENGTH),
});

export function validateQuery(raw: unknown): string | null {
  const parsed = wordRequestSchema.safeParse(raw);
  if (!parsed.success) return null;
  const rawWord = parsed.data.word;
  const normalized = rawWord.normalize("NFC");
  if (
    !normalized ||
    normalized.length > MAX_QUERY_LENGTH ||
    FORBIDDEN_QUERY_CHARS.test(normalized) ||
    !HAS_LETTER.test(normalized)
  )
    return null;
  return normalized;
}

function compareUtf8(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

function lruGet<T>(cache: Map<string, T>, key: string): T | undefined {
  const value = cache.get(key);
  if (value === undefined) return undefined;
  cache.delete(key);
  cache.set(key, value);
  return value;
}

function lruSet<T>(cache: Map<string, T>, key: string, value: T): void {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > MAX_SHARD_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

export class DictionaryStore {
  readonly rootDir: string;
  private manifest: Manifest | null = null;
  private readonly formCache = new Map<string, FormShard>();
  private readonly entryCache = new Map<string, EntryShard>();
  private readonly formLoads = new Map<string, Promise<FormShard>>();
  private readonly entryLoads = new Map<string, Promise<EntryShard>>();

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveSafe(relPath: string): string {
    const resolved = path.resolve(this.rootDir, relPath);
    if (!resolved.startsWith(this.rootDir + path.sep)) {
      throw new Error("Invalid shard path");
    }
    return resolved;
  }

  private async loadManifest(): Promise<Manifest> {
    if (this.manifest) return this.manifest;
    const raw = await readFile(this.resolveSafe("manifest.json"), "utf8");
    const parsed = manifestSchema.parse(JSON.parse(raw));
    // Verify form shard maxKey order is strictly ascending in UTF-8 byte order.
    for (let i = 1; i < parsed.formShards.length; i++) {
      if (
        compareUtf8(
          parsed.formShards[i - 1].maxKey,
          parsed.formShards[i].maxKey,
        ) >= 0
      ) {
        throw new Error("Unsorted form shard manifest");
      }
    }
    this.manifest = parsed;
    return parsed;
  }

  private async loadGzJson(
    relPath: string,
    expectedSha256: string,
    expectedBytes: number,
  ): Promise<unknown> {
    const full = this.resolveSafe(relPath);
    const gz = await readFile(full);
    if (gz.byteLength !== expectedBytes || gz.byteLength > MAX_SHARD_GZ_BYTES) {
      throw new Error("Shard size mismatch");
    }
    const actualSha = createHash("sha256").update(gz).digest("hex");
    if (actualSha !== expectedSha256) {
      throw new Error("Shard checksum mismatch");
    }
    const inflated = gunzipSync(gz, { maxOutputLength: MAX_SHARD_RAW_BYTES });
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(inflated));
  }

  private async getFormShard(manifest: Manifest, index: number): Promise<FormShard> {
    const meta = manifest.formShards[index];
    const cached = lruGet(this.formCache, meta.file);
    if (cached) return cached;
    const pending = this.formLoads.get(meta.file);
    if (pending) return pending;
    const loading = this.loadGzJson(meta.file, meta.sha256, meta.bytes).then(
      (raw) => {
        const parsed = rawFormShardSchema.parse(raw);
        lruSet(this.formCache, meta.file, parsed);
        return parsed;
      },
    );
    this.formLoads.set(meta.file, loading);
    try {
      return await loading;
    } finally {
      if (this.formLoads.get(meta.file) === loading)
        this.formLoads.delete(meta.file);
    }
  }

  private async getEntryShard(
    manifest: Manifest,
    index: number,
  ): Promise<EntryShard> {
    const meta = manifest.entryShards[index];
    if (!meta) throw new Error("Entry shard index out of range");
    const cached = lruGet(this.entryCache, meta.file);
    if (cached) return cached;
    const pending = this.entryLoads.get(meta.file);
    if (pending) return pending;
    const loading = this.loadGzJson(meta.file, meta.sha256, meta.bytes).then(
      (raw) => {
        const parsed = rawEntryShardSchema.parse(raw);
        lruSet(this.entryCache, meta.file, parsed);
        return parsed;
      },
    );
    this.entryLoads.set(meta.file, loading);
    try {
      return await loading;
    } finally {
      if (this.entryLoads.get(meta.file) === loading)
        this.entryLoads.delete(meta.file);
    }
  }

  private findFormShardIndex(manifest: Manifest, query: string): number {
    let lo = 0;
    let hi = manifest.formShards.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const cmp = compareUtf8(manifest.formShards[mid].maxKey, query);
      if (cmp >= 0) {
        if (mid === 0 || compareUtf8(manifest.formShards[mid - 1].maxKey, query) < 0) {
          return mid;
        }
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }
    return -1;
  }

  async lookup(query: string): Promise<DictionaryResponse> {
    const manifest = await this.loadManifest();
    const attribution: DictionaryResponse["attribution"] = {
      datasetVersion: manifest.datasetVersion,
      sourceUrl: manifest.sourceUrl,
      sourceDumpDate: manifest.sourceDumpDate,
      sourceExtractedDate: manifest.sourceExtractedDate,
      license: manifest.license,
      licenseUrl: manifest.licenseUrl,
      text: manifest.attribution,
    };

    const shardIdx = this.findFormShardIndex(manifest, query);
    if (shardIdx < 0) {
      return { query, found: false, entries: [], attribution };
    }

    const shard = await this.getFormShard(manifest, shardIdx);
    const ordered: Array<{ id: string; match: "direct" | "form" }> = [];
    const seen = new Set<string>();

    if (Object.hasOwn(shard.d, query)) {
      for (const id of shard.d[query]) {
        if (!seen.has(id)) {
          seen.add(id);
          ordered.push({ id, match: "direct" });
        }
      }
    }
    if (Object.hasOwn(shard.f, query)) {
      for (const id of shard.f[query]) {
        if (!seen.has(id)) {
          seen.add(id);
          ordered.push({ id, match: "form" });
        }
      }
    }

    if (ordered.length === 0) {
      return { query, found: false, entries: [], attribution };
    }

    const limited = ordered.slice(0, MAX_RESULTS);
    const entries: DictionaryEntry[] = [];
    for (const item of limited) {
      const eShardIdx = Number.parseInt(item.id.slice(3, 5), 16);
      const eShard = await this.getEntryShard(manifest, eShardIdx);
      if (!Object.hasOwn(eShard, item.id)) {
        throw new Error("Missing referenced entry");
      }
      const raw = eShard[item.id];
      const entry: DictionaryEntry = {
        id: item.id,
        lemma: raw.w,
        pos: raw.p,
        match: item.match,
        ...(raw.g ? { gender: raw.g } : {}),
        ...(raw.pl ? { plural: raw.pl } : {}),
        senses: raw.s.map((s) => ({ id: s.i, gloss: s.g })),
      };
      entries.push(entry);
    }

    return dictionaryResponseSchema.parse({
      query,
      found: true,
      entries,
      attribution,
    });
  }
}

export type DictionaryCandidate = {
  id: string;
  lemma: string;
  pos: DictionaryEntry["pos"];
  gender?: DictionaryEntry["gender"];
  plural?: DictionaryEntry["plural"];
  senses: DictionaryEntry["senses"];
};

export type ParagraphCandidate = {
  wordId: number;
  surface: string;
  entries: DictionaryCandidate[];
};

const paragraphFillers = new Set(
  "der die das den dem des ein eine einer eines einem einen ich du er sie es wir ihr mich dich uns euch sich man mir dir ihm ihnen mein meine meinen meinem meiner meines dein deine deinen deinem deiner deines sein seine seinen seinem seiner seines ihr ihre ihren ihrem ihrer ihres unser unsere unseren unserem unserer unseres euer eure euren eurem eurer eures diese dieser dieses diesen diesem jener jene jenes jenen jenem wer was in im ins auf aus bei durch für mit nach ohne um von vom vor zu zur zum am an ans ab als aufs beim fürs übers bis über unter hinter neben zwischen gegen seit und oder aber doch denn sondern ob obwohl bevor nachdem während weil wenn dass dann auch so wie da ist sind war waren hat hatte haben wird werden".split(
    " ",
  ),
);
const separableParticles = new Set(
  "ab an auf aus bei dazwischen ein entgegen entlang entlangher heraus herein herab heran herauf heraus herum herunter hervor hinweg hin hinab hinauf hinein hinaus hinterher hoch los mit nach nieder vorbei weg weiter wieder zu zurecht zurück zusammen".split(
    " ",
  ),
);

function candidate(entry: DictionaryEntry): DictionaryCandidate {
  return {
    id: entry.id,
    lemma: entry.lemma,
    pos: entry.pos,
    ...(entry.gender ? { gender: entry.gender } : {}),
    ...(entry.plural ? { plural: entry.plural } : {}),
    senses: entry.senses.slice(0, MAX_CANDIDATE_SENSES),
  };
}

export async function paragraphCandidates(
  store: DictionaryStore,
  query: Query,
): Promise<ParagraphCandidate[]> {
  const words = tokens(query);
  const chosen = new Map<string, number>();
  const selected = query.selection
    ? words.findIndex(
        (word) =>
          word.index === query.selection!.start &&
          word.index + word.segment.length === query.selection!.end,
      )
    : -1;
  for (let id = 0; id < words.length && chosen.size < MAX_PARAGRAPH_WORDS; id++) {
    const surface = words[id].segment.normalize("NFC");
    if (
      surface.length < 3 &&
      id !== selected &&
      !separableParticles.has(surface.toLocaleLowerCase("de"))
    )
      continue;
    if (
      paragraphFillers.has(surface.toLocaleLowerCase("de")) &&
      id !== selected &&
      !separableParticles.has(surface.toLocaleLowerCase("de"))
    )
      continue;
    if (!chosen.has(surface)) chosen.set(surface, id);
  }
  if (selected >= 0) chosen.set(words[selected].segment.normalize("NFC"), selected);

  const bySurface = new Map<string, DictionaryEntry[]>();
  await Promise.all(
    [...chosen.keys()].map(async (surface) => {
      const result = await store.lookup(surface);
      if (result.found) bySurface.set(surface, result.entries);
    }),
  );

  const particles = new Set(
    words
      .map((word) => word.segment.toLocaleLowerCase("de").normalize("NFC"))
      .filter((word) => separableParticles.has(word)),
  );
  const compounds = new Map<string, DictionaryEntry[]>();
  const combinations = new Set<string>();
  for (const [surface, entries] of bySurface) {
    for (const base of entries) {
      if (base.pos !== "verb") continue;
      for (const particle of particles) {
        const joined = (particle + base.lemma).normalize("NFC");
        if (joined.length <= 64 && joined !== base.lemma)
          combinations.add(joined);
      }
    }
  }
  await Promise.all(
    [...combinations].slice(0, MAX_COMPOUND_QUERIES).map(async (joined) => {
      const result = await store.lookup(joined);
      const exact = result.entries.filter(
        (entry) =>
          entry.match === "direct" &&
          entry.pos === "verb" &&
          entry.lemma === joined,
      );
      if (exact.length) compounds.set(joined, exact);
    }),
  );

  const result: ParagraphCandidate[] = [];
  for (let wordId = 0; wordId < words.length; wordId++) {
    const surface = words[wordId].segment.normalize("NFC");
    const entries = [...(bySurface.get(surface) ?? [])];
    const paired = new Set<string>();
    for (const [baseSurface, baseEntries] of bySurface) {
      const verbs = baseEntries.filter((entry) => entry.pos === "verb");
      if (!verbs.length) continue;
      for (const particle of particles) {
        if (
          surface !== baseSurface &&
          surface.toLocaleLowerCase("de") !== particle
        )
          continue;
        for (const verb of verbs) {
          const joined = (particle + verb.lemma).normalize("NFC");
          if (compounds.has(joined)) {
            const matches = compounds.get(joined)!;
            entries.push(...matches);
            for (const entry of matches) paired.add(entry.id);
          }
        }
      }
    }
    entries.sort(
      (a, b) =>
        Number(paired.has(b.id)) - Number(paired.has(a.id)) ||
        Number(b.match === "direct") - Number(a.match === "direct"),
    );
    const unique = new Map<string, DictionaryCandidate>();
    for (const entry of entries) {
      if (!unique.has(entry.id)) unique.set(entry.id, candidate(entry));
    }
    if (unique.size)
      result.push({
        wordId,
        surface: words[wordId].segment,
        entries: [...unique.values()].slice(0, MAX_CANDIDATE_ENTRIES),
      });
  }
  const prioritized =
    selected < 0
      ? result
      : [...result].sort(
          (a, b) => Number(b.wordId === selected) - Number(a.wordId === selected),
        );
  const bounded: ParagraphCandidate[] = [];
  for (const item of prioritized) {
    if (
      Buffer.byteLength(JSON.stringify([...bounded, item]), "utf8") <=
      MAX_CANDIDATE_BYTES
    )
      bounded.push(item);
  }
  return bounded;
}

export type SentenceCandidates = {
  start: number;
  end: number;
  wordIds: number[];
  candidates: ParagraphCandidate[];
};

const MAX_STREAM_WORDS = 48;

export async function sentenceParagraphCandidates(
  store: DictionaryStore,
  query: Query,
  orderedRanges: TextRange[],
): Promise<SentenceCandidates[]> {
  const words = tokens(query);
  const selectedWordId = query.selection
    ? words.findIndex(
        (word) =>
          word.index === query.selection!.start &&
          word.index + word.segment.length === query.selection!.end,
      )
    : -1;

  // Map each sentence range to its global paragraph word IDs.
  const groups = orderedRanges.map((range) => ({
    range,
    wordIds: sentenceWordIds(query, range, words),
  }));

  // Collect unique surfaces prioritized by sentence order (selected sentence first).
  const chosenSurfaces = new Set<string>();
  if (selectedWordId >= 0) {
    chosenSurfaces.add(words[selectedWordId].segment.normalize("NFC"));
  }
  for (const { wordIds } of groups) {
    for (const id of wordIds) {
      if (chosenSurfaces.size >= MAX_STREAM_WORDS) break;
      const surface = words[id].segment.normalize("NFC");
      if (
        surface.length < 3 &&
        id !== selectedWordId &&
        !separableParticles.has(surface.toLocaleLowerCase("de"))
      )
        continue;
      if (
        paragraphFillers.has(surface.toLocaleLowerCase("de")) &&
        id !== selectedWordId &&
        !separableParticles.has(surface.toLocaleLowerCase("de"))
      )
        continue;
      chosenSurfaces.add(surface);
    }
  }

  // Parallel read-only lookup for every unique surface once across the paragraph.
  const bySurface = new Map<string, DictionaryEntry[]>();
  await Promise.all(
    [...chosenSurfaces].map(async (surface) => {
      const result = await store.lookup(surface);
      if (result.found) bySurface.set(surface, result.entries);
    }),
  );

  // Build compound verb queries strictly within each sentence (never cross-sentence).
  const groupParticles = groups.map(({ wordIds }) => {
    const particles = new Set<string>();
    for (const id of wordIds) {
      const lower = words[id].segment.toLocaleLowerCase("de").normalize("NFC");
      if (separableParticles.has(lower)) particles.add(lower);
    }
    return particles;
  });

  const compoundQueries = new Set<string>();
  groups.forEach(({ wordIds }, idx) => {
    const particles = groupParticles[idx];
    if (!particles.size) return;
    for (const id of wordIds) {
      const surface = words[id].segment.normalize("NFC");
      const entries = bySurface.get(surface);
      if (!entries) continue;
      for (const base of entries) {
        if (base.pos !== "verb") continue;
        for (const particle of particles) {
          const joined = (particle + base.lemma).normalize("NFC");
          if (joined.length <= 64 && joined !== base.lemma) {
            compoundQueries.add(joined);
          }
        }
      }
    }
  });

  const compounds = new Map<string, DictionaryEntry[]>();
  await Promise.all(
    [...compoundQueries].slice(0, MAX_COMPOUND_QUERIES).map(async (joined) => {
      const result = await store.lookup(joined);
      const exact = result.entries.filter(
        (entry) =>
          entry.match === "direct" &&
          entry.pos === "verb" &&
          entry.lemma === joined,
      );
      if (exact.length) compounds.set(joined, exact);
    }),
  );

  // Assemble per-sentence candidate lists using global word IDs and within-sentence compounds only.
  let remainingBytes = MAX_CANDIDATE_BYTES;
  return groups.map(({ range, wordIds }, idx) => {
    const particles = groupParticles[idx];
    const sentenceSurfaces = new Set(
      wordIds.map((id) => words[id].segment.normalize("NFC")),
    );
    const items: ParagraphCandidate[] = [];
    for (const wordId of wordIds) {
      const surface = words[wordId].segment.normalize("NFC");
      const entries = [...(bySurface.get(surface) ?? [])];
      const paired = new Set<string>();
      for (const baseSurface of sentenceSurfaces) {
        const baseEntries = bySurface.get(baseSurface);
        if (!baseEntries) continue;
        const verbs = baseEntries.filter((entry) => entry.pos === "verb");
        if (!verbs.length) continue;
        for (const particle of particles) {
          if (
            surface !== baseSurface &&
            surface.toLocaleLowerCase("de") !== particle
          )
            continue;
          for (const verb of verbs) {
            const joined = (particle + verb.lemma).normalize("NFC");
            const matches = compounds.get(joined);
            if (matches) {
              entries.push(...matches);
              for (const entry of matches) paired.add(entry.id);
            }
          }
        }
      }
      entries.sort(
        (a, b) =>
          Number(paired.has(b.id)) - Number(paired.has(a.id)) ||
          Number(b.match === "direct") - Number(a.match === "direct"),
      );
      const unique = new Map<string, DictionaryCandidate>();
      for (const entry of entries) {
        if (!unique.has(entry.id)) unique.set(entry.id, candidate(entry));
      }
      if (unique.size) {
        items.push({
          wordId,
          surface: words[wordId].segment,
          entries: [...unique.values()].slice(0, MAX_CANDIDATE_ENTRIES),
        });
      }
    }
    const prioritized =
      selectedWordId >= 0 && wordIds.includes(selectedWordId)
        ? [...items].sort(
            (a, b) =>
              Number(b.wordId === selectedWordId) -
              Number(a.wordId === selectedWordId),
          )
        : items;
    const bounded: ParagraphCandidate[] = [];
    for (const item of prioritized) {
      const size = Buffer.byteLength(JSON.stringify(item), "utf8") + 1;
      if (size > remainingBytes) break;
      bounded.push(item);
      remainingBytes -= size;
    }
    return {
      start: range.start,
      end: range.end,
      wordIds,
      candidates: bounded,
    };
  });
}

const storesByDir = new Map<string, DictionaryStore>();

export function defaultDictionaryDir(env: NodeJS.ProcessEnv): string {
  return env.LESY_DICTIONARY_DIR
    ? path.resolve(env.LESY_DICTIONARY_DIR)
    : path.resolve(process.cwd(), "data/dictionary");
}

function getStore(dir: string): DictionaryStore {
  let store = storesByDir.get(dir);
  if (!store) {
    store = new DictionaryStore(dir);
    storesByDir.set(dir, store);
  }
  return store;
}

export function dictionaryStore(env: NodeJS.ProcessEnv = process.env) {
  return getStore(defaultDictionaryDir(env));
}

export async function serveDictionary(
  req: Request,
  env: NodeJS.ProcessEnv = process.env,
  storeOverride?: DictionaryStore,
): Promise<Response> {
  if (req.method !== "POST") {
    return new Response(null, {
      status: 405,
      headers: { ...headers, Allow: "POST" },
    });
  }
  let url: URL;
  let body: unknown;
  try {
    url = new URL(req.url);
    if (
      url.search ||
      req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
        "application/json" ||
      req.headers.has("content-encoding")
    )
      return fail(400);
    body = await boundedJson(req, 1024);
  } catch {
    return fail(400);
  }
  const query = validateQuery(body);
  if (!query) {
    return Response.json(
      { error: "invalid_query" },
      { status: 400, headers },
    );
  }

  try {
    const store = storeOverride ?? dictionaryStore(env);
    const result = await store.lookup(query);
    return Response.json(result, { status: 200, headers });
  } catch {
    // Fail closed with no query, path, stack, or passage text in logs or body.
    return fail(503);
  }
}
