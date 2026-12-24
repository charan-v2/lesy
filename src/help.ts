import { z } from "zod";

export const limit = 1200;
export const request = z.strictObject({
  paragraph: z.string().min(1).max(limit),
  selection: z
    .strictObject({ start: z.int().nonnegative(), end: z.int().positive() })
    .nullable(),
});
export type Query = z.infer<typeof request>;
export function tokens({ paragraph }: Query) {
  return Array.from(
    new Intl.Segmenter("de", { granularity: "word" }).segment(paragraph),
  ).filter((w) => w.isWordLike);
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
  constructor(code: InvalidAnswer["code"]) {
    super("Invalid answer");
    this.code = code;
  }
}
function check(text: string, max: number) {
  if (
    !text.trim() ||
    text.length > max ||
    /[<>\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/.test(text)
  )
    throw new InvalidAnswer("text");
}
export function validate(q: Query, raw: unknown) {
  const selected = target(q),
    list = tokens(q),
    result = format.parse(raw);
  const seen = new Set<number>();
  if (result.terms.length > 6) throw new InvalidAnswer("terms");
  for (const t of result.terms) {
    check(t.lemma, 100);
    check(t.german, 300);
    check(t.english, 180);
    if (!t.parts.length || t.parts.length > 6) throw new InvalidAnswer("parts");
    for (const part of t.parts) {
      if (seen.has(part.id)) throw new InvalidAnswer("duplicate");
      if (list[part.id]?.segment !== part.form) throw new InvalidAnswer("form");
      seen.add(part.id);
    }
  }
  if (selected !== null && !seen.has(selected))
    throw new InvalidAnswer("selection");
  check(result.translation, 3000);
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
  if (
    list.length >= 4 &&
    result.terms.some(
      (term) =>
        list.length - term.parts.length >= 2 &&
        normalized(result.translation) === normalized(term.english),
    )
  )
    throw new InvalidAnswer("translation-gloss");
  check(result.hint, 350);
  check(result.strongerHint, 350);
  if (
    result.hint.trim() === result.strongerHint.trim() ||
    [result.hint, result.strongerHint].some((h) =>
      h.includes(result.translation),
    )
  )
    throw new InvalidAnswer("hints");
  return result;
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
  "der die das den dem des ein eine einer eines einem einen ich du er sie es wir ihr mich dich uns euch sich man mir dir ihm ihnen mein dein sein seine seiner meine deine diese dieser dieses diesen diesem jene jener wer was in im ins auf aus bei durch für mit nach ohne um von vom vor zu zur zum am an ans ab als aufs beim fürs übers bis über unter hinter neben zwischen gegen seit und oder aber doch denn sondern ob obwohl bevor nachdem während weil wenn dass dann auch so wie da ist sind war waren hat hatte haben wird werden".split(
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
      t.parts.length === 1 &&
      (grammatical ||
        filler.has(lemma) ||
        (filler.has(t.parts[0].form.toLocaleLowerCase("de")) &&
          t.pos !== "phrase"))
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
