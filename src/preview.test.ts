import { afterEach, beforeEach, expect, it, vi } from "vitest";
import help from "../api/help";
import { train } from "./practice";

const origin = "https://preview.example";
const defaults = {
  origin,
  "content-type": "application/json",
  "x-lesy-mode": "preview",
  "x-lesy-consent": "send-selection",
};
const example = { paragraph: train, selection: { start: 3, end: 8 } };
function post(
  body: unknown = example,
  headers: Record<string, string> = defaults,
) {
  return help.fetch(
    new Request(origin + "/api/help", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}
beforeEach(() => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_GIT_COMMIT_REF", "staging");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

it.each([
  ["VERCEL_ENV", "production"],
  ["VERCEL_ENV", "development"],
  ["VERCEL", ""],
  ["VERCEL_GIT_COMMIT_REF", "main"],
  ["VERCEL_GIT_COMMIT_REF", "feat/mobile-reader"],
  ["VERCEL_GIT_COMMIT_REF", ""],
])("HELP-6 · deny outside the preview for %s=%s", async (key, value) => {
  vi.stubEnv(key, value);
  const response = await post();
  expect(response.status).toBe(404);
  expect(await response.text()).toBe("");
});
it("HELP-1 · deny missing consent, cross-origin and mode escalation before processing", async () => {
  const { ["x-lesy-consent"]: consent, ...without } = defaults;
  for (const h of [
    without,
    { ...defaults, origin: "null" },
    { ...defaults, origin: "https://other.example" },
    { ...defaults, "x-lesy-mode": "live" },
    { ...defaults, "x-lesy-consent": "no" },
  ]) {
    const response = await post(example, h);
    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.text()).toBe("");
  }
  expect((await help.fetch(new Request(origin + "/api/help"))).status).toBe(
    405,
  );
  expect(
    (await post(example, { ...defaults, "content-type": "text/plain" })).status,
  ).toBe(415);
});
it("HELP-2 HELP-6 · reject partial words, unsupported examples, extra fields and oversized bodies", async () => {
  for (const body of [
    { ...example, title: "wrong" },
    { ...example, selection: { start: 3, end: 6 } },
    { ...example, selection: { start: 3, end: 8, book: "wrong" } },
  ])
    expect((await post(body)).status).toBe(400);
  expect(
    (await post({ paragraph: "Unbekannte Zeile.", selection: null })).status,
  ).toBe(422);
  expect(
    (await post({ ...example, selection: { start: 0, end: 2 } })).status,
  ).toBe(422);
  expect((await post("a".repeat(1025))).status).toBe(413);
});
it("HELP-2 · a valid preview request uses no model or outgoing HTTP transport", async () => {
  vi.stubEnv("OPENROUTER_API_KEY", "test-only");
  const network = vi.fn(() => {
    throw new Error("outgoing request");
  });
  vi.stubGlobal("fetch", network);
  try {
    const response = await post();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toMatchObject({
      terms: [
        {
          lemma: "einsteigen",
          parts: [
            { id: 1, form: "stieg" },
            { id: 5, form: "ein" },
          ],
        },
      ],
    });
    expect(network).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
