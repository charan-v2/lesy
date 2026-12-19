// Keys are forms in the bundled story. The two parts of "stieg … ein"
// share one entry only in the train sentence.
export type Entry = [lemma: string, german: string, english: string];
const board: Entry = [
  "einsteigen",
  "In einen Zug oder Bus gehen, um mitzufahren.",
  "to get on, to board",
];
const lexicon: Record<string, Entry> = {
  am: ["am", "Kurz für „an dem“.", "at the, by the"],
  bahnhof: [
    "der Bahnhof",
    "Hier halten Züge und Menschen steigen ein und aus.",
    "train station",
  ],
  licht: ["das Licht", "Etwas, das die Umgebung hell macht.", "light"],
  noch: ["noch ein", "Es kommt ein weiteres dazu.", "another"],
  über: ["über", "Höher als etwas anderes.", "above"],
  dächern: ["das Dach", "Der obere Teil eines Hauses.", "roof · here, roofs"],
  wurde: [
    "werden",
    "Etwas ändert sich. Es war dunkel, jetzt ist es hell.",
    "became, grew",
  ],
  hell: ["hell", "Mit viel Licht, nicht dunkel.", "bright, light"],
  zug: ["der Zug", "Mehrere Wagen, die zusammen auf Schienen fahren.", "train"],
  in: ["in", "Hier zeigt das Wort, wohin er geht.", "into"],
  er: ["er", "Das Wort steht für den Mann in der Geschichte.", "he"],
  den: ["den", "Hier der Artikel vor „Zug“ im Akkusativ.", "the"],
  tasche: ["die Tasche", "Darin kann man Dinge mitnehmen.", "bag, pocket"],
  trug: ["tragen", "Er hatte etwas dabei.", "carried"],
  flasche: ["die Flasche", "Ein Gefäß mit einem schmalen Hals.", "bottle"],
  zettel: [
    "der Zettel",
    "Ein kleines Stück Papier für eine Nachricht.",
    "slip of paper",
  ],
  winzigen: ["winzig", "Sehr, sehr klein.", "tiny"],
  strömung: [
    "die Strömung",
    "Das Wasser bewegt sich in eine bestimmte Richtung.",
    "current",
  ],
  leuchtturm: [
    "der Leuchtturm",
    "Ein hoher Turm mit Licht, der Schiffen den Weg zeigt.",
    "lighthouse",
  ],
  vorbeifuhr: [
    "vorbeifahren",
    "Ein Fahrzeug kommt und fährt weiter.",
    "passed by",
  ],
  fähre: [
    "die Fähre",
    "Ein Schiff, das Menschen ans andere Ufer bringt.",
    "ferry",
  ],
  eingezeichnet: [
    "einzeichnen",
    "Etwas in einem Bild mitzeichnen.",
    "drawn in",
  ],
  stattdessen: [
    "stattdessen",
    "Etwas anderes passiert als erwartet.",
    "instead",
  ],
  frühstücksbrot: [
    "das Frühstücksbrot",
    "Das Brot, das er morgens isst.",
    "bread for breakfast",
  ],
  ferne: ["die Ferne", "Ein Ort weit weg von hier.", "distance"],
  möwen: [
    "die Möwe",
    "Ein Vogel, den man oft am Meer sieht.",
    "gull · here, gulls",
  ],
  meer: ["das Meer", "Eine große Fläche mit Salzwasser.", "sea"],
  gleis: ["das Gleis", "Die Schienen, auf denen der Zug fährt.", "track"],
  postbote: ["der Postbote", "Jemand, der Briefe bringt.", "postman"],
  geländer: [
    "das Geländer",
    "Daran kann man sich festhalten, damit man nicht fällt.",
    "railing",
  ],
  wartete: ["warten", "Sie blieb dort, bis er kam.", "waited"],
  schwester: [
    "die Schwester",
    "Ein Mädchen oder eine Frau mit denselben Eltern.",
    "sister",
  ],
  gefunden: ["finden", "Man entdeckt etwas oder erreicht ein Ziel.", "found"],
  weg: ["der Weg", "So kommt man von einem Ort zum anderen.", "way, path"],
  möwe: ["die Möwe", "Ein Vogel, den man oft am Meer sieht.", "gull"],
};
export function lookup(index: number, word: string): Entry | undefined {
  const key = word.toLowerCase();
  if (index === 2 && (key === "stieg" || key === "ein")) return board;
  if (index !== 2 && (key === "den" || key === "in")) return;
  return Object.hasOwn(lexicon, key) ? lexicon[key] : undefined;
}
type Note = { terms: string[]; hints: [string, string]; translation: string };
export const notes: Note[] = [
  {
    terms: ["Bahnhof", "Am"],
    hints: ["Wo beginnt die Reise?", "„Am“ verbindet „an“ mit „dem“."],
    translation: "At the station",
  },
  {
    terms: ["Licht", "Dächern", "hell", "wurde", "noch", "Über"],
    hints: [
      "Was verändert sich über der Stadt?",
      "„Wurde“ zeigt eine Veränderung. Lies „es wurde hell“ zusammen.",
    ],
    translation:
      "One light, then another. It was growing light above the rooftops.",
  },
  {
    terms: ["stieg", "Zug", "in", "den", "Er"],
    hints: [
      "Schau auf das letzte Wort. Zu welchem Verb könnte es gehören?",
      "„Stieg“ und „ein“ gehören zusammen. Der Infinitiv ist „einsteigen“.",
    ],
    translation: "He got on the train.",
  },
  {
    terms: [
      "Strömung",
      "Leuchtturm",
      "Zettel",
      "winzigen",
      "vorbeifuhr",
      "Fähre",
      "eingezeichnet",
      "Stattdessen",
      "Frühstücksbrot",
      "Ferne",
      "Möwen",
      "Tasche",
      "trug",
      "Flasche",
    ],
    hints: [
      "Was findet er am Fluss? Achte darauf, worauf sich „sie“ jeweils bezieht.",
      "Bei „gegen die Strömung“ geht es um die Flasche. Bei „schrieb sie ihm“ ist seine Schwester gemeint.",
    ],
    translation:
      "He carried a small green bottle in his bag. It was empty except for a little sand and a slip of paper with his sister’s address written on it in tiny letters. He had found the bottle by the river three days earlier. Try as he might, he couldn’t explain how it had made it all the way here against the current. His sister lived by the sea, and ever since she had bought the old lighthouse there, she had written him a letter every Sunday. Always on blue paper, always with a drawing of the first ship to pass the tower early that morning. Sometimes it was a fishing boat with red nets, sometimes a ferry on whose deck she had even drawn in the bicycles one by one. Only last Sunday no letter had come. Instead, here was this bottle beside his breakfast bread, rolling a little closer to the window at every bend. He picked it up and looked out through the green glass. The houses grew smaller, the fields wider, and at last he could make out the first gulls in the distance. One of them flew alongside the train for a while, as if it wanted to show him the way.",
  },
  {
    terms: ["Meer", "Am"],
    hints: [
      "Die Überschrift nennt einen Ort.",
      "„Am“ sagt hier, dass man nah am Wasser ist.",
    ],
    translation: "By the sea",
  },
  {
    terms: [
      "Postbote",
      "Gleis",
      "Geländer",
      "Möwe",
      "wartete",
      "Weg",
      "gefunden",
      "Schwester",
    ],
    hints: [
      "Wer wartet auf wen? Achte auf „seine“ und „ihr“.",
      "„Hat … gefunden“ ist eine Frage über etwas, das schon passiert ist.",
    ],
    translation:
      "His sister was already waiting by the track. “Well?” she asked. “Did my little postman find his way?” Behind her, a gull was perched on the railing.",
  },
];
