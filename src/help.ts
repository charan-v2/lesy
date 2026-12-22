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
  code: z.enum(["ok", "personal", "shared", "busy", "duplicate"]),
});
export type Allowance = z.infer<typeof allowance>;
export const consent = "openrouter-cohere-fp8-paragraph-v2";
function check(text: string, max: number) {
  if (
    !text.trim() ||
    text.length > max ||
    /[<>\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/.test(text)
  )
    throw Error();
}
export function validate(q: Query, raw: unknown) {
  const selected = target(q),
    list = tokens(q),
    result = format.parse(raw);
  const seen = new Set<number>();
  if (!result.terms.length || result.terms.length > 6) throw Error();
  for (const t of result.terms) {
    check(t.lemma, 100);
    check(t.german, 300);
    check(t.english, 180);
    if (!t.parts.length || t.parts.length > 6) throw Error();
    for (const part of t.parts) {
      if (seen.has(part.id) || list[part.id]?.segment !== part.form)
        throw Error();
      seen.add(part.id);
    }
  }
  if (selected !== null && !seen.has(selected)) throw Error();
  check(result.translation, 3000);
  check(result.hint, 350);
  check(result.strongerHint, 350);
  if (
    result.hint.trim() === result.strongerHint.trim() ||
    [result.hint, result.strongerHint].some((h) =>
      h.includes(result.translation),
    )
  )
    throw Error();
  return result;
}
