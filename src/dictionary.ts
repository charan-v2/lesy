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
