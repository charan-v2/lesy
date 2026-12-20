import { target, tokens, type Query } from "../src/help.ts";
import { supported, train as trainSentence, banks } from "../src/practice.ts";
// Never generate answers for arbitrary prose.
export function fixtureAnswer(q: Query) {
  if (!supported(q)) return null;
  const train = q.paragraph === trainSentence;
  const words = tokens(q);
  const parts = (...ids: number[]) =>
    ids.map((id) => ({ id, form: words[id].segment }));
  const repeated = q.paragraph === banks;
  const terms = repeated
    ? [
        {
          lemma: "die Bank",
          german: "Ein langer Sitz für mehrere Personen.",
          english: "bench",
          parts: parts(1),
        },
        {
          lemma: "die Bank",
          german: "Ein Ort für Geldgeschäfte.",
          english: "bank",
          parts: parts(5),
        },
      ]
    : train
      ? [
          {
            lemma: "einsteigen",
            german: "In einen Zug gehen, um mitzufahren.",
            english: "to board",
            parts: parts(1, 5),
          },
          {
            lemma: "der Zug",
            german: "Ein Fahrzeug auf Schienen.",
            english: "train",
            parts: parts(4),
          },
        ]
      : [
          {
            lemma: "steigen",
            german: "Der Preis wird höher.",
            english: "to rise",
            parts: parts(2),
          },
          {
            lemma: "eins",
            german: "Die Zahl vor „Prozent“.",
            english: "one",
            parts: parts(4),
          },
        ];
  const id = target(q);
  if (id !== null) {
    const matches = terms.filter((t) => t.parts.some((p) => p.id === id));
    return matches.length ? { terms: matches } : null;
  }
  if (repeated)
    return {
      terms,
      hint: "Achte auf die beiden Artikel vor „Bank“.",
      strongerHint:
        "„Vor“ beschreibt hier einen Ort. Deshalb steht die zweite „Bank“ im Dativ.",
      translation: "The bench stood in front of the bank.",
    };
  return {
    terms,
    hint: train ? "Schau auf das letzte Wort." : "Welche Größe verändert sich?",
    strongerHint: train
      ? "„Stieg“ und „ein“ bilden ein trennbares Verb."
      : "„Um“ nennt hier die Größe der Änderung.",
    translation: train
      ? "He got on the train."
      : "The price rose by one percent.",
  };
}
