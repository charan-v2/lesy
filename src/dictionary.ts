import { z } from "zod";

const entryId = z.string().regex(/^de_[0-9a-f]{16}$/);
const senseId = z.string().regex(/^ds_[0-9a-f]{16}$/);
const pos = z.enum([
  "noun",
  "verb",
  "adj",
  "adv",
  "pron",
  "prep",
  "conj",
  "det",
  "article",
  "num",
  "intj",
  "particle",
  "contraction",
  "name",
  "phrase",
  "prep_phrase",
  "proverb",
  "prefix",
  "suffix",
  "infix",
  "interfix",
  "circumfix",
  "circumpos",
  "postp",
  "character",
  "symbol",
  "abbrev",
  "punct",
  "other",
]);

export const dictionaryEntrySchema = z.strictObject({
  id: entryId,
  lemma: z.string().min(1).max(120),
  pos,
  match: z.enum(["direct", "form"]),
  gender: z.array(z.enum(["m", "f", "n"])).max(3).optional(),
  plural: z.array(z.string().min(1).max(120)).max(3).optional(),
  senses: z
    .array(z.strictObject({ id: senseId, gloss: z.string().min(1).max(220) }))
    .min(1)
    .max(8),
});

export const dictionaryResponseSchema = z.strictObject({
  query: z.string().min(1).max(64),
  found: z.boolean(),
  entries: z.array(dictionaryEntrySchema).max(20),
  attribution: z.strictObject({
    datasetVersion: z.string().min(1).max(120),
    sourceUrl: z.string().url(),
    sourceDumpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    sourceExtractedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    license: z.string().min(1).max(64),
    licenseUrl: z.string().url(),
    text: z.string().min(1).max(400),
  }),
});

export type DictionaryEntry = z.infer<typeof dictionaryEntrySchema>;
export type DictionaryResponse = z.infer<typeof dictionaryResponseSchema>;

const responseCache = new Map<string, DictionaryResponse>();
const inFlight = new Map<string, Promise<DictionaryResponse>>();
const MAX_CACHE_SIZE = 200;
const MAX_PREFETCH_WORDS = 8;
const MAX_PREFETCH_PARALLEL = 3;
const filler = new Set(
  "der die das den dem des ein eine einer eines einem einen ich du er sie es wir ihr mich dich uns euch sich man mir dir ihm ihnen mein meine meinen meinem meiner meines dein deine deinen deinem deiner deines sein seine seinen seinem seiner seines ihr ihre ihren ihrem ihrer ihres unser unsere unseren unserem unserer unseres euer eure euren eurem eurer eures dieser diese dieses diesen diesem dieser jener jene jenes jenen jenem in im ins auf aus bei durch für mit nach ohne um von vom vor zu zur zum am an als und oder aber doch denn sondern ob obwohl bevor nachdem während weil wenn dass dann auch so wie da ist sind war waren hat hatte haben wird werden bis".split(
    " ",
  ),
);
let activePrefetches = 0;
const prefetchQueue: (() => void)[] = [];

function schedulePrefetch(word: string) {
  return new Promise<DictionaryResponse>((resolve, reject) => {
    const run = () => {
      activePrefetches++;
      void lookupDictionary(word).then(resolve, reject).finally(() => {
        activePrefetches--;
        prefetchQueue.shift()?.();
      });
    };
    if (activePrefetches < MAX_PREFETCH_PARALLEL) run();
    else prefetchQueue.push(run);
  });
}

export type PrefetchedDictionary = {
  word: string;
  result?: DictionaryResponse;
  failed?: true;
};

export async function prefetchSentenceDictionary(
  sentence: string,
  explicitWords: string[] = [],
): Promise<PrefetchedDictionary[]> {
  const explicit = new Set(explicitWords.map((word) => word.normalize("NFC")));
  const candidates = Array.from(
    new Intl.Segmenter("de", { granularity: "word" }).segment(sentence),
  )
    .filter((part) => part.isWordLike)
    .map((part) => part.segment.normalize("NFC"));
  const seen = new Set<string>();
  const prioritized = [
    ...explicit,
    ...candidates.filter((word) => !filler.has(word.toLocaleLowerCase("de"))),
  ];
  const unique = prioritized
    .filter((word) => {
      if (seen.has(word)) return false;
      seen.add(word);
      return true;
    });
  const words = [
    ...unique.slice(0, explicit.size),
    ...unique.slice(explicit.size, MAX_PREFETCH_WORDS),
  ];
  const results: PrefetchedDictionary[] = new Array(words.length);
  await Promise.all(
    words.map((word, index) =>
      schedulePrefetch(word).then(
        (result) => {
          results[index] = { word, result };
        },
        () => {
          results[index] = { word, failed: true };
        },
      ),
    ),
  );
  return results;
}

export async function lookupDictionary(word: string) {
  const query = word.normalize("NFC");
  const cached = responseCache.get(query);
  if (cached) return cached;

  const pending = inFlight.get(query);
  if (pending) return pending;

  const request = (async () => {
    const response = await fetch("/api/dictionary", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ word: query }),
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("Dictionary unavailable");
    const result = dictionaryResponseSchema.parse(await response.json());
    if (result.query !== query) throw new Error("Unexpected dictionary word");
    responseCache.set(query, result);
    if (responseCache.size > MAX_CACHE_SIZE) {
      const oldest = responseCache.keys().next().value;
      if (oldest !== undefined) responseCache.delete(oldest);
    }
    return result;
  })();
  inFlight.set(query, request);
  try {
    return await request;
  } finally {
    if (inFlight.get(query) === request) inFlight.delete(query);
  }
}
