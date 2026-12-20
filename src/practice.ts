import { target, type Query } from "./help.ts";

// Only these original practice sentences and occurrences can leave the
// preview reader. Keep the definitions and translations on the server.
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
