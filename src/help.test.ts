import { it, expect, vi } from "vitest";
import { live } from "../server/provider";
import { mode } from "../server/mode";
import { demo } from "../server/demo";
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
  expect(validate(q, demo(q)).terms[0].lemma).toBe(lemma);
});
it("rejects extra metadata, partial words, missing translations and incorrect references", () => {
  const q: Query = { paragraph: train, selection: null };
  expect(() => request.parse({ ...q, title: "private" })).toThrow();
  expect(() => target({ ...q, selection: { start: 3, end: 6 } })).toThrow();
  expect(() => validate(q, { ...demo(q), translation: "" })).toThrow();
  const word = { ...q, selection: { start: 3, end: 8 } };
  const term = demo(word)!.terms[0];
  for (const parts of [
    [{ id: 4, form: "Zug" }],
    [{ id: 1, form: "ein" }],
    [],
  ]) {
    expect(() => validate(word, { terms: [{ ...term, parts }] })).toThrow();
  }
});
it("HELP-6 · no live mode even with complete configuration", () => {
  expect(mode({})).toBe("off");
  expect(mode({ LESY_MODE: "live", LESY_MODEL: "model" })).toBe("off");
  const configured = {
    LESY_MODE: "live",
    LESY_MODEL: "model",
    OPENAI_API_KEY: "fixture",
  };
  expect(mode(configured)).toBe("off");
  expect(mode({ ...configured, NODE_ENV: "production" })).toBe("off");
});

it("uses the Responses SDK with strict schemas, no tools or storage and a stub transport", async () => {
  vi.stubEnv("OPENAI_API_KEY", "fixture");
  vi.stubEnv("LESY_MODEL", "test-model");
  try {
    for (const selection of [null, { start: 3, end: 8 }]) {
      const q = { paragraph: train, selection };
      const expected = demo(q);
      let calls = 0;
      const answer = await live(q, async (url, init) => {
        calls++;
        expect(String(url)).toBe("https://api.openai.com/v1/responses");
        const body = JSON.parse(String(init?.body));
        expect(body.store).toBe(false);
        expect(body.tools).toBeUndefined();
        expect(body.text.format).toMatchObject({
          strict: true,
          type: "json_schema",
          name: selection ? "word" : "paragraph",
        });
        expect(JSON.parse(body.input)).toEqual({
          paragraph: train,
          selected: selection ? 1 : null,
          words: ["Er", "stieg", "in", "den", "Zug", "ein"],
        });
        return Response.json({
          status: "completed",
          output: [
            {
              type: "message",
              role: "assistant",
              content: [
                { type: "output_text", text: JSON.stringify(expected) },
              ],
            },
          ],
        });
      });
      expect(calls).toBe(1);
      expect(validate(q, answer)).toEqual(expected);
    }
  } finally {
    vi.unstubAllEnvs();
  }
});
