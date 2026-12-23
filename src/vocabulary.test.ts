import { expect, it } from "vitest";
import { paraphrase, vocabulary } from "./help";
it("AI-29 · suppress only standalone filler and duplicate senses", () => {
  const entry = (lemma: string, english: string, form = lemma, id = 0) => ({
    lemma,
    english,
    german: "",
    parts: [{ form, id }],
  });
  const bank = entry("die Bank", "bench", "Bank");
  const other = entry("die Bank", "bank", "Bank", 3);
  const idiom = {
    ...entry("im Stich lassen", "to let down"),
    parts: [
      { form: "im", id: 4 },
      { form: "Stich", id: 5 },
      { form: "lassen", id: 6 },
    ],
  };
  expect(
    vocabulary([
      bank,
      entry("die Bank", "Bench.", "Bank", 1),
      other,
      entry("in", "in"),
      entry("der", "the"),
      entry("er", "he"),
      entry("und", "and"),
      idiom,
    ]),
  ).toEqual([bank, other, idiom]);
  expect(
    paraphrase({
      ...entry("warten", "to wait", "wartet"),
      german: "Auf etwas warten.",
    }),
  ).toBe("");
  expect(
    paraphrase({
      ...entry("warten", "to wait", "wartet"),
      german: "Bleiben, bis etwas passiert.",
    }),
  ).toBe("Bleiben, bis etwas passiert.");
});
