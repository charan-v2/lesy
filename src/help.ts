import { z } from "zod";

export const limit = 3000;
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
  parts: z.array(z.strictObject({ id: z.int(), form: z.string() })),
});
export const wordFormat = z.strictObject({ terms: z.array(term) });
export const paragraphFormat = wordFormat.extend({
  hint: z.string(),
  strongerHint: z.string(),
  translation: z.string(),
});
export type Answer =
  z.infer<typeof wordFormat> | z.infer<typeof paragraphFormat>;
function check(value: string, max: number) {
  if (!value.trim() || value.length > max) throw Error();
}
export function validate(q: Query, raw: unknown): Answer {
  const selected = target(q);
  const note = selected === null ? paragraphFormat.parse(raw) : undefined;
  const result = note ?? wordFormat.parse(raw);
  const list = tokens(q);
  if (
    result.terms.length < 1 ||
    result.terms.length > (selected === null ? 8 : 1)
  )
    throw Error();
  const seen = new Set<number>();
  for (const t of result.terms) {
    check(t.lemma, 100);
    check(t.german, 400);
    check(t.english, 250);
    if (!t.parts.length || t.parts.length > 6) throw Error();
    for (const part of t.parts) {
      if (seen.has(part.id) || list[part.id]?.segment !== part.form)
        throw Error();
      seen.add(part.id);
    }
  }
  if (selected !== null && !seen.has(selected)) throw Error();
  if (note) {
    check(note.translation, 6000);
    check(note.hint, 400);
    check(note.strongerHint, 400);
    if (
      note.hint === note.strongerHint ||
      [note.hint, note.strongerHint].some((h) => h.includes(note.translation))
    )
      throw Error();
  }
  return result;
}
