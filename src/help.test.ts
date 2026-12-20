import { it, expect } from "vitest";

import { fixtureAnswer } from "../tests/answers";
import { request, validate, target, type Query } from "./help";
const train = "Er stieg in den Zug ein.";
const price = "Der Preis stieg um ein Prozent.";
it.each([
  [train, "stieg", "einsteigen"],
  [train, "ein", "einsteigen"],
  [price, "stieg", "steigen"],
  [price, "ein", "eins"],
])("resolves %s / %s by exact occurrence", (paragraph, word, lemma) => {
  const start = paragraph.indexOf(word);
  const q = { paragraph, selection: { start, end: start + word.length } };
  expect(validate(q, fixtureAnswer(q)).terms[0].lemma).toBe(lemma);
});
it("rejects extra metadata, partial words, missing translations and incorrect references", () => {
  const q: Query = { paragraph: train, selection: null };
  expect(() => request.parse({ ...q, title: "private" })).toThrow();
  expect(() => target({ ...q, selection: { start: 3, end: 6 } })).toThrow();
  expect(() => validate(q, { ...fixtureAnswer(q), translation: "" })).toThrow();
  const word = { ...q, selection: { start: 3, end: 8 } };
  const term = fixtureAnswer(word)!.terms[0];
  for (const parts of [
    [{ id: 4, form: "Zug" }],
    [{ id: 1, form: "ein" }],
    [],
  ]) {
    expect(() => validate(word, { terms: [{ ...term, parts }] })).toThrow();
  }
});
