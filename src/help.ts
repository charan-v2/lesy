import { z } from "zod";

export const limit = 1200;
export const textRange = z.strictObject({
  start: z.int().nonnegative(),
  end: z.int().positive(),
});
export type TextRange = z.infer<typeof textRange>;
export const request = z.strictObject({
  paragraph: z.string().min(1).max(limit),
  selection: textRange.nullable(),
  sentence: textRange.optional(),
});
export type Query = z.infer<typeof request>;
export function tokens({ paragraph }: Pick<Query, "paragraph">) {
  return Array.from(
    new Intl.Segmenter("de", { granularity: "word" }).segment(paragraph),
  ).filter((w) => w.isWordLike);
}
export function sentences(paragraph: string): TextRange[] {
  const wordSegmenter = new Intl.Segmenter("de", { granularity: "word" });
  const result: TextRange[] = [];
  for (const seg of new Intl.Segmenter("de", {
    granularity: "sentence",
  }).segment(paragraph)) {
    const raw = seg.segment;
    const lead = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const start = seg.index + lead;
    const end = start + trimmed.length;
    if (Array.from(wordSegmenter.segment(trimmed)).some((w) => w.isWordLike)) {
      result.push({ start, end });
    }
  }
  return result;
}
export function sentenceWordIds(
  q: Pick<Query, "paragraph">,
  range: TextRange,
  words = tokens(q),
): number[] {
  const ids: number[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.index >= range.start && w.index + w.segment.length <= range.end) {
      ids.push(i);
    }
  }
  return ids;
}
export function targetSentence(q: Query) {
  if (!q.sentence) throw Error();
  const all = sentences(q.paragraph);
  const selected = all.find(
    (s) => s.start === q.sentence!.start && s.end === q.sentence!.end,
  );
  if (!selected) throw Error();
  if (q.selection) {
    target(q);
    if (
      q.selection.start < selected.start ||
      q.selection.end > selected.end
    ) {
      throw Error();
    }
  }
  return {
    selected,
    all,
    rest: all.filter((s) => s !== selected),
  };
}
export function target(q: Query) {
  const list = tokens(q);
  if (!list.length) throw Error();
  if (!q.selection) return null;
  const index = list.findIndex(
    (w) =>
      w.index === q.selection!.start &&
      w.index + w.segment.length === q.selection!.end,
  );
  if (index < 0) throw Error();
  return index;
}

// Ask for numbered surface forms rather than model-calculated character offsets.
const term = z.strictObject({
  lemma: z.string(),
  pos: z
    .string()
    .max(32)
    .regex(/^[A-Za-z -]+$/)
    .optional(),
  german: z.string(),
  english: z.string(),
  senseId: z.string().regex(/^ds_[0-9a-f]{16}$/).optional(),
  parts: z.array(
    z.strictObject({ id: z.int().nonnegative(), form: z.string() }),
  ),
});
export const format = z.strictObject({
  terms: z.array(term),
  hint: z.string(),
  strongerHint: z.string(),
  translation: z.string(),
});
export type Answer = z.infer<typeof format>;
export const allowance = z.object({
  remaining: z.int().min(0).max(30),
  resetAt: z.int().positive(),
  code: z.enum(["ok", "personal", "shared", "busy", "duplicate", "network"]),
});
export type Allowance = z.infer<typeof allowance>;
export const streamEvent = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("sentence"),
    start: z.int().nonnegative(),
    end: z.int().positive(),
    answer: format,
  }),
  z.strictObject({
    type: z.literal("complete"),
    allowance,
  }),
  z.strictObject({
    type: z.literal("error"),
    allowance: allowance.optional(),
    providerBusy: z.boolean().optional(),
  }),
]);
export type StreamEvent = z.infer<typeof streamEvent>;
export const consent = "openrouter-parasail-fp8-intentional-books-v3";
export class InvalidAnswer extends Error {
  readonly code:
    | "text"
    | "terms"
    | "parts"
    | "duplicate"
    | "form"
    | "selection"
    | "hints"
    | "translation-gloss";
  readonly textIssue?: {
    field: "lemma" | "german" | "english" | "translation" | "hint" | "strongerHint";
    reason: "empty" | "length" | "unsafe-character";
  };
  constructor(code: InvalidAnswer["code"], textIssue?: InvalidAnswer["textIssue"]) {
    super("Invalid answer");
    this.code = code;
    this.textIssue = textIssue;
  }
}
function check(text: string, max: number, field: NonNullable<InvalidAnswer["textIssue"]>["field"]) {
  const reason = !text.trim() ? "empty" : text.length > max ? "length" :
    /[<>\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/.test(text) ? "unsafe-character" : undefined;
  if (reason) throw new InvalidAnswer("text", { field, reason });
}
// Harmless arrow notation is common in language explanations. Normalize only
// whitespace-delimited arrows; markup and controls still fail validation.
function normalizeHint(text: string) {
  return text.replace(/(?<=\s)(<->|->|<-|=>)(?=\s)/g, (arrow) => (
    { "<->": "↔", "->": "→", "<-": "←", "=>": "⇒" }[arrow] ?? arrow
  ));
}
function validateScoped(
  list: ReturnType<typeof tokens>,
  allowedIds: Set<number> | null,
  selected: number | null,
  raw: unknown,
) {
  const result = format.parse(raw);
  result.hint = normalizeHint(result.hint);
  result.strongerHint = normalizeHint(result.strongerHint);
  const seen = new Set<number>();
  if (result.terms.length > 6) throw new InvalidAnswer("terms");
  for (const t of result.terms) {
    check(t.lemma, 100, "lemma");
    check(t.german, 300, "german");
    check(t.english, 180, "english");
    if (!t.parts.length || t.parts.length > 6) throw new InvalidAnswer("parts");
    for (const part of t.parts) {
      if (seen.has(part.id)) throw new InvalidAnswer("duplicate");
      if (allowedIds !== null && !allowedIds.has(part.id))
        throw new InvalidAnswer("parts");
      if (list[part.id]?.segment !== part.form) throw new InvalidAnswer("form");
      seen.add(part.id);
    }
  }
  if (selected !== null && !seen.has(selected))
    throw new InvalidAnswer("selection");
  check(result.translation, 3000, "translation");
  // Compare complete fields only. A short greeting or a whole idiom can
  // legitimately translate to its gloss.
  const normalized = (value: string) =>
    value
      .normalize("NFKC")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/[.!?]+$/u, "")
      .trim();
  const wordCount = allowedIds ? allowedIds.size : list.length;
  if (
    wordCount >= 4 &&
    result.terms.some(
      (term) =>
        wordCount - term.parts.length >= 2 &&
        normalized(result.translation) === normalized(term.english),
    )
  )
    throw new InvalidAnswer("translation-gloss");
  check(result.hint, 350, "hint");
  check(result.strongerHint, 350, "strongerHint");
  if (
    result.hint.trim() === result.strongerHint.trim() ||
    [result.hint, result.strongerHint].some((h) =>
      h.includes(result.translation),
    )
  )
    throw new InvalidAnswer("hints");
  return result;
}
export function validate(q: Query, raw: unknown) {
  return validateScoped(tokens(q), null, target(q), raw);
}
export function validateSentence(q: Query, range: TextRange, raw: unknown) {
  const list = tokens(q);
  const all = sentences(q.paragraph);
  if (!all.some((s) => s.start === range.start && s.end === range.end)) {
    throw new InvalidAnswer("parts");
  }
  const ids = sentenceWordIds(q, range, list);
  if (!ids.length) throw new InvalidAnswer("parts");
  const allowedIds = new Set(ids);
  const globalSelected = target(q);
  const selected =
    globalSelected !== null && allowedIds.has(globalSelected)
      ? globalSelected
      : null;
  return validateScoped(list, allowedIds, selected, raw);
}

export function termForWord(a: Answer, id: number, form: string) {
  const exact = a.terms.find((t) => t.parts.some((part) => part.id === id));
  if (exact) return exact;
  return a.terms.find(
    (t) =>
      !!t.senseId && t.parts.some((part) => part.form === form),
  );
}

export function mergeAnswers(
  existing: Answer,
  incoming: Answer,
  focusId?: number,
): Answer {
  const terms = [...existing.terms];
  const focus =
    focusId === undefined
      ? undefined
      : incoming.terms.find((term) =>
          term.parts.some((part) => part.id === focusId),
        );
  if (focus) {
    const focusParts = new Set(focus.parts.map((part) => part.id));
    for (let i = terms.length - 1; i >= 0; i--) {
      if (terms[i].parts.some((part) => focusParts.has(part.id)))
        terms.splice(i, 1);
    }
    if (terms.length >= 6) terms.pop();
    terms.push(focus);
  }
  const usedParts = new Set(
    terms.flatMap((t) => t.parts.map((part) => part.id)),
  );
  const usedSenses = new Set(
    terms.flatMap((t) => (t.senseId ? [t.senseId] : [])),
  );
  for (const term of incoming.terms) {
    if (
      terms.length >= 6 ||
      term === focus ||
      (term.senseId && usedSenses.has(term.senseId)) ||
      term.parts.some((part) => usedParts.has(part.id))
    )
      continue;
    terms.push(term);
    for (const part of term.parts) usedParts.add(part.id);
    if (term.senseId) usedSenses.add(term.senseId);
  }
  return { ...existing, terms };
}

const filler = new Set(
  "der die das den dem des ein eine einer eines einem einen ich du er sie es wir ihr mich dich uns euch sich man mir dir ihm ihnen mein meine meinen meinem meiner meines dein deine deinen deinem deiner deines sein seine seinen seinem seiner seines ihr ihre ihren ihrem ihrer ihres unser unsere unseren unserem unserer unseres euer eure euren eurem eurer eures diese dieser dieses diesen diesem jener jene jenes jenen jenem wer was in im ins auf aus bei durch für mit nach ohne um von vom vor zu zur zum am an ans ab als aufs beim fürs übers bis über unter hinter neben zwischen gegen seit und oder aber doch denn sondern ob obwohl bevor nachdem während weil wenn dass dann auch so wie da ist sind war waren hat hatte haben wird werden".split(
    " ",
  ),
);
export function vocabulary(terms: Answer["terms"]) {
  const seen = new Set<string>();
  return terms.filter((t) => {
    const lemma = t.lemma.trim().toLocaleLowerCase("de");
    const grammatical =
      /^(article|preposition|pronoun|conjunction|determiner|definite article|indefinite article)$/i.test(
        t.pos ?? "",
      );
    if (
      filler.has(lemma) ||
      (grammatical && !lemma.includes(" ")) ||
      (t.parts.length === 1 &&
        filler.has(t.parts[0].form.toLocaleLowerCase("de")) &&
        t.pos !== "phrase" &&
        t.pos !== "prep_phrase" &&
        t.pos !== "proverb")
    )
      return false;
    const key =
      lemma +
      "|" +
      t.english
        .toLowerCase()
        .replace(/^to /, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
export function uncoveredVocabulary(
  terms: Answer["terms"],
  dictionaryEntries: ReadonlyArray<{
    lemma: string;
    senses: ReadonlyArray<{ id: string }>;
  }>,
) {
  const normalizeLemma = (lemma: string) =>
    lemma
      .normalize("NFC")
      .trim()
      .toLocaleLowerCase("de")
      .replace(/^(der|die|das)\s+/u, "")
      .replace(/\s+/g, " ");
  const lemmas = new Set(dictionaryEntries.map(({ lemma }) => normalizeLemma(lemma)));
  const senses = new Set(
    dictionaryEntries.flatMap(({ senses: entries }) =>
      entries.map(({ id }) => id),
    ),
  );
  return vocabulary(terms).filter((term) => {
    if (term.senseId && senses.has(term.senseId)) return false;
    if (
      term.pos === "phrase" ||
      term.pos === "prep_phrase" ||
      term.pos === "proverb" ||
      (term.pos === "verb" && term.parts.length > 1)
    )
      return true;
    return !lemmas.has(normalizeLemma(term.lemma));
  });
}
export function paraphrase(t: Answer["terms"][number]) {
  const head = t.lemma
    .toLocaleLowerCase("de")
    .replace(/^(der|die|das) /, "")
    .trim();
  const meaning = t.german.toLocaleLowerCase("de");
  return [head, ...t.parts.map((p) => p.form.toLocaleLowerCase("de"))].some(
    (w) => w.length > 2 && meaning.split(/[^\p{L}]+/u).includes(w),
  )
    ? ""
    : t.german;
}
