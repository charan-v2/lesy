import { target, tokens, type Query } from "./help.ts";

// Only these original practice sentences and occurrences can leave the
// preview reader. Never accept user-supplied prose for these choices.
export const train = "Er stieg in den Zug ein.";
export const price = "Der Preis stieg um ein Prozent.";
export const banks = "Die Bank stand vor der Bank.";
const examples = new Map([
  [train, [1, 4, 5]],
  [price, [2, 4]],
  [banks, [1, 5]],
]);
export function supported(q: Query) {
  const ids = examples.get(q.paragraph);
  if (!ids) return false;
  const id = target(q);
  return id === null || ids.includes(id);
}

export const passages = { train, price, banks };
export type Choice = { example: keyof typeof passages; word: number | null };
export function exampleQuery({ example, word }: Choice): Query | undefined {
  const paragraph = passages[example];
  if (word === null) return { paragraph, selection: null };
  if (!examples.get(paragraph)?.includes(word)) return;
  const token = tokens({ paragraph, selection: null })[word];
  return {
    paragraph,
    selection: { start: token.index, end: token.index + token.segment.length },
  };
}
