import { target, tokens, type Query } from "./help.ts";
// Deliberately restricted to the two regression sentences. No simulated answers for other prose.
export function demo(q: Query) {
  const train = q.paragraph === "Er stieg in den Zug ein.";
  if (!train && q.paragraph !== "Der Preis stieg um ein Prozent.") return null;
  const words = tokens(q);
  const parts = (...ids: number[]) =>
    ids.map((id) => ({ id, form: words[id].segment }));
  const terms = train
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
