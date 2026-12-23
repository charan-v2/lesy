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
  german: z.string(),
  english: z.string(),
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
export const consent = "openrouter-deepinfra-fp8-paragraph-v2";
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
  if (!result.terms.length || result.terms.length > 6)
    throw new InvalidAnswer("terms");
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
