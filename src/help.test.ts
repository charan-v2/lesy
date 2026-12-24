import { describe, expect, it } from "vitest";
import {
  mergeAnswers,
  termForWord,
  uncoveredVocabulary,
  vocabulary,
  type Answer,
} from "./help.ts";

const existing: Answer = {
  terms: [
    {
      lemma: "tragen",
      pos: "verb",
      german: "etwas mit sich nehmen",
      english: "to carry",
      senseId: "ds_1111111111111111",
      parts: [{ id: 1, form: "trug" }],
    },
  ],
  hint: "Keep the first hint.",
  strongerHint: "Keep the stronger hint.",
  translation: "Keep the complete translation.",
};

describe("AI-34 · Cached paragraph merge", () => {
  it("adds only missing, non-overlapping vocabulary and preserves the complete analysis", () => {
    const merged = mergeAnswers(existing, {
      terms: [
        {
          lemma: "tragen",
          pos: "verb",
          german: "duplicate sense",
          english: "duplicate sense",
          senseId: "ds_1111111111111111",
          parts: [{ id: 2, form: "trägst" }],
        },
        {
          lemma: "die Flasche",
          pos: "noun",
          german: "Behälter für Getränke",
          english: "bottle",
          senseId: "ds_2222222222222222",
          parts: [{ id: 3, form: "Flasche" }],
        },
        {
          lemma: "leer",
          pos: "adjective",
          german: "not overlapping",
          english: "empty",
          senseId: "ds_3333333333333333",
          parts: [{ id: 1, form: "trug" }],
        },
      ],
      hint: "Do not replace the first hint.",
      strongerHint: "Do not replace the stronger hint.",
      translation: "Do not replace the complete translation.",
    });

    expect(merged).toMatchObject({
      hint: existing.hint,
      strongerHint: existing.strongerHint,
      translation: existing.translation,
    });
    expect(merged.terms.map(({ lemma }) => lemma)).toEqual([
      "tragen",
      "die Flasche",
    ]);
  });

  it("keeps a newly requested focus when merging into a full paragraph vocabulary", () => {
    const full: Answer = {
      ...existing,
      terms: Array.from({ length: 6 }, (_, index) => ({
        lemma: "term" + index,
        german: "German meaning",
        english: "English meaning",
        senseId: `ds_${String(index + 10).padStart(16, "0")}`,
        parts: [{ id: index, form: "word" + index }],
      })),
    };
    const focus = {
      lemma: "die Flasche",
      pos: "noun",
      german: "Behälter für Getränke",
      english: "bottle",
      senseId: "ds_2222222222222222",
      parts: [{ id: 8, form: "Flasche" }],
    };

    const merged = mergeAnswers(full, {
      terms: [focus],
      hint: "New focus hint",
      strongerHint: "New focus hint, explained",
      translation: "A full new translation.",
    }, 8);

    expect(merged.terms).toHaveLength(6);
    expect(merged.terms.at(-1)).toEqual(focus);
    expect(merged.terms.some((term) => term.parts.some((part) => part.id === 8)))
      .toBe(true);
    expect(merged.hint).toBe(existing.hint);
    expect(merged.translation).toBe(existing.translation);
  });

  it("reuses a cached dictionary sense for another occurrence of the same form only", () => {
    const cached: Answer = {
      ...existing,
      terms: [
        {
          ...existing.terms[0],
          parts: [{ id: 1, form: "Bank" }],
        },
      ],
    };

    expect(termForWord(cached, 4, "Bank")).toEqual(cached.terms[0]);
    expect(termForWord(cached, 4, "bank")).toBeUndefined();
  });

  it("AI-29 · omits standalone function words even across multiple tokens", () => {
    const terms: Answer["terms"] = [
      {
        lemma: "und",
        pos: "conjunction",
        german: "Verbindet Wörter.",
        english: "and",
        parts: [
          { id: 1, form: "und" },
          { id: 2, form: "und" },
        ],
      },
      {
        lemma: "je nachdem",
        pos: "phrase",
        german: "Eine feste Wendung.",
        english: "depending on",
        parts: [
          { id: 3, form: "je" },
          { id: 4, form: "nachdem" },
        ],
      },
    ];

    expect(vocabulary(terms).map(({ lemma }) => lemma)).toEqual([
      "je nachdem",
    ]);
  });

  it("hides dictionary-covered AI terms but keeps unmatched phrases and separable verbs", () => {
    const terms: Answer["terms"] = [
      {
        lemma: "der Garten",
        german: "Grüne Fläche.",
        english: "garden",
        parts: [{ id: 1, form: "Garten" }],
      },
      {
        lemma: "Gartenfläche",
        german: "Grüne Fläche.",
        english: "garden plot",
        senseId: "ds_1111111111111111",
        parts: [{ id: 7, form: "Gartenfläche" }],
      },
      {
        lemma: "die Flasche",
        german: "Behälter.",
        english: "bottle",
        parts: [{ id: 2, form: "Flasche" }],
      },
      {
        lemma: "aufstehen",
        pos: "verb",
        german: "Sich erheben.",
        english: "to get up",
        parts: [
          { id: 3, form: "steht" },
          { id: 4, form: "auf" },
        ],
      },
      {
        lemma: "ins Gras beißen",
        pos: "phrase",
        german: "Eine Redewendung.",
        english: "to kick the bucket",
        parts: [
          { id: 5, form: "ins" },
          { id: 6, form: "beißen" },
        ],
      },
    ];

    expect(
      uncoveredVocabulary(terms, [
        {
          lemma: "Garten",
          senses: [{ id: "ds_1111111111111111" }],
        },
        {
          lemma: "der Flasche",
          senses: [{ id: "ds_2222222222222222" }],
        },
      ]).map(({ lemma }) => lemma),
    ).toEqual(["aufstehen", "ins Gras beißen"]);
  });
});
