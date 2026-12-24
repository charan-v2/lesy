import { expect, test, type Page } from "@playwright/test";
import { importBook } from "./helpFixture";

const consent = "openrouter-parasail-fp8-intentional-books-v3";
const guest = "a905ef72-c483-4942-92e0-ae40c2f91001";
const contextSense = "ds_0000000000000101";
const paragraph = "Er trug die Flasche. Sie war leer.";

type HelpBody = {
  paragraph: string;
  selection: { start: number; end: number } | null;
  sentence: { start: number; end: number };
};
type SentenceWindow = Window & {
  __sentenceRequests?: { body: HelpBody; accept: string | null }[];
  __releaseSentenceStream?: () => void;
};

function ranges(text: string) {
  const wordSegmenter = new Intl.Segmenter("de", { granularity: "word" });
  return Array.from(
    new Intl.Segmenter("de", { granularity: "sentence" }).segment(text),
    ({ segment, index }) => {
      const trimmed = segment.trim();
      const start = index + segment.length - segment.trimStart().length;
      const end = start + trimmed.length;
      if (
        !trimmed ||
        !Array.from(wordSegmenter.segment(trimmed)).some((part) => part.isWordLike)
      )
        return undefined;
      return { start, end };
    },
  ).filter((range): range is { start: number; end: number } => !!range);
}

function dictionaryResponse(word: string, id: number): import("../src/dictionary").DictionaryResponse {
  const garden = word.toLocaleLowerCase("de") === "garten";
  const lowerWord = word.toLocaleLowerCase("de");
  if (lowerWord === "stehen" || lowerWord === "bleibt")
    return {
      query: word,
      found: false,
      entries: [],
      attribution: dictionaryResponse("fixture", 1).attribution,
    };
  if (lowerWord === "zug")
    return {
      query: word,
      found: true,
      entries: [
        {
          id: "de_0000000000000301",
          lemma: "Zug",
          pos: "name",
          match: "direct",
          senses: [{ id: "ds_0000000000000301", gloss: "a town in Switzerland" }],
        },
        {
          id: "de_0000000000000302",
          lemma: "Zug",
          pos: "noun",
          match: "direct",
          gender: ["m"],
          plural: ["Züge"],
          senses: [{ id: "ds_0000000000000302", gloss: "a train" }],
        },
      ],
      attribution: dictionaryResponse("fixture", 1).attribution,
    };
  if (lowerWord === "grüne" || lowerWord === "grüner") {
    const adjective: import("../src/dictionary").DictionaryEntry = {
      id: "de_0000000000000401",
      lemma: "grün",
      pos: "adj",
      match: "form",
      senses: [
        { id: "ds_0000000000000401", gloss: "green" },
        { id: "ds_0000000000000402", gloss: "green in color" },
      ],
    };
    const verb: import("../src/dictionary").DictionaryEntry = {
      id: "de_0000000000000402",
      lemma: "grünen",
      pos: "verb",
      match: "form",
      senses: [{ id: "ds_0000000000000403", gloss: "to make green" }],
    };
    return {
      query: word,
      found: true,
      entries: lowerWord === "grüne" ? [verb, adjective] : [adjective, verb],
      attribution: dictionaryResponse("fixture", 1).attribution,
    };
  }
  return {
    query: word,
    found: true,
    entries: [
      {
        id: `de_${String(id).padStart(16, "0")}`,
        lemma:
          garden ? "der Garten" : word === "Schwester" ? "die Schwester" : word,
        pos:
          garden || word === "Schwester"
            ? "noun"
            : word === "Der"
              ? "article"
              : "noun",
        match: "direct",
        ...(garden
          ? { gender: ["m"], plural: ["Gärten"] }
          : word === "Schwester"
            ? { gender: ["f"], plural: ["Schwestern"] }
            : {}),
        senses: [
          {
            id: `ds_${String(id).padStart(16, "0")}`,
            gloss:
              garden
                ? "garden"
                : word === "Schwester"
                  ? "a sister"
                  : `fixture meaning for ${word}`,
          },
          {
            id: garden
              ? contextSense
              : `ds_${String(id + 100).padStart(16, "0")}`,
            gloss: garden ? "a garden plot" : `another sense for ${word}`,
          },
        ],
      },
      ...(garden
        ? [
            {
              id: `de_${String(id + 200).padStart(16, "0")}`,
              lemma: "der Garten",
              pos: "noun" as const,
              match: "direct" as const,
              gender: ["m" as const],
              plural: ["Gärten"],
              senses: [
                {
                  id: `ds_${String(id + 200).padStart(16, "0")}`,
                  gloss: "a landscaped outdoor area",
                },
              ],
            },
          ]
        : []),
    ],
    attribution: {
      datasetVersion: "fixture-1",
      sourceUrl: "https://kaikki.org/dictionary/German/",
      sourceDumpDate: "2026-10-01",
      sourceExtractedDate: "2026-10-30",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
      text: "Derived from English Wiktionary; test fixture attribution.",
    },
  };
}

function fixtureId(word: string) {
  let hash = 2166136261;
  for (const character of word.normalize("NFC").toLocaleLowerCase("de"))
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  return hash || 1;
}

async function setup(
  page: Page,
  options: {
    stream: "paused" | "error" | "busy" | "immediate";
    quota?: { remaining: number; code: "ok" | "personal"; };
    contextualGarden?: boolean;
    contextualGrune?: boolean;
    contextualStanding?: boolean;
  },
) {
  const dictionaryCalls: string[] = [];
  await page.route("**/api/help", async (route) => {
    const request = route.request();
    if (request.headers()["x-lesy-action"] === "allowance")
      return route.fulfill({
        json: {
          allowance: {
            ...options.quota,
            remaining: options.quota?.remaining ?? 30,
            code: options.quota?.code ?? "ok",
            resetAt: Math.floor(Date.now() / 1000) + 3600,
          },
        },
      });
    if (request.method() === "GET") {
      return route.fulfill({ json: { guest } });
    }
    return route.fulfill({ status: 404 });
  });
  await page.route("**/api/dictionary", async (route) => {
    const request = route.request();
    const body = request.postDataJSON() as { word: string };
    dictionaryCalls.push(body.word);
    return route.fulfill({
      json: dictionaryResponse(body.word, fixtureId(body.word)),
    });
  });
  await page.addInitScript(
    ({
      permission,
      mode,
      contextualGarden,
      contextualGrune,
      contextualStanding,
    }) => {
      localStorage.setItem("lesy.help.permission", permission);
      const browser = window as SentenceWindow;
      const nativeFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (
          url.pathname !== "/api/help" ||
          request.method !== "POST" ||
          request.headers.get("accept") !== "application/x-ndjson"
        )
          return nativeFetch(request);

        const body = (await request.clone().json()) as HelpBody;
        browser.__sentenceRequests ??= [];
        browser.__sentenceRequests.push({
          body,
          accept: request.headers.get("accept"),
        });
        const wordParts = Array.from(
          new Intl.Segmenter("de", { granularity: "word" }).segment(
            body.paragraph,
          ),
        ).filter((part) => part.isWordLike);
        const sentenceParts = Array.from(
          new Intl.Segmenter("de", { granularity: "sentence" }).segment(
            body.paragraph,
          ),
        )
          .map(({ segment, index }) => {
            const trimmed = segment.trim();
            const start = index + segment.length - segment.trimStart().length;
            const end = start + trimmed.length;
            if (
              !trimmed ||
              !Array.from(
                new Intl.Segmenter("de", { granularity: "word" }).segment(
                  trimmed,
                ),
              ).some((part) => part.isWordLike)
            )
              return undefined;
            return { start, end };
          })
          .filter((range): range is { start: number; end: number } => !!range);
        const allowance = {
          code: "ok",
          remaining: 29,
          resetAt: Math.floor(Date.now() / 1000) + 3600,
        };
        const answerFor = (range: { start: number; end: number }) => {
          const text = body.paragraph.slice(range.start, range.end);
          const gardenId = wordParts.findIndex(
            (word) => word.segment === "Garten",
          );
          const terms =
            contextualGarden &&
            gardenId >= 0 &&
            text.includes("Garten")
              ? [
                  {
                    lemma: "der Garten",
                    pos: "noun",
                    german: "Ein grüner Außenbereich.",
                    english: "a garden",
                    senseId: "ds_0000000000000101",
                    parts: [{ id: gardenId, form: "Garten" }],
                  },
                ]
                : contextualGrune && text.includes("grüne")
                  ? [
                      {
                        lemma: "grün",
                        pos: "adjective",
                        german: "Eine Farbe oder deren Ausprägung.",
                        english: "green",
                        senseId: "ds_0000000000000402",
                        parts: [
                          {
                            id: wordParts.findIndex(
                              (word) => word.segment === "grüne",
                            ),
                            form: "grüne",
                          },
                        ],
                      },
                    ]
                  : contextualStanding && text.includes("stehen")
                    ? [
                        {
                          lemma: "stehen",
                          pos: "verb",
                          german: "to remain on one's feet",
                          english: "to stand",
                          parts: [
                            {
                              id: wordParts.findIndex(
                                (word) => word.segment === "stehen",
                              ),
                              form: "stehen",
                            },
                          ],
                        },
                      ]
                    : [];
          const second = range.start !== sentenceParts[0]?.start;
          return {
            terms,
            hint: second ? "Hint for the selected sentence." : "Hint for the first sentence.",
            strongerHint: second
              ? "A clearer selected-sentence hint."
              : "A clearer first-sentence hint.",
            translation: second
              ? "Translation of the selected sentence."
              : "Translation of the first sentence.",
          };
        };
        const selectedIndex = sentenceParts.findIndex(
          (range) =>
            range.start === body.sentence.start &&
            range.end === body.sentence.end,
        );
        const selectedRange = sentenceParts[selectedIndex];
        if (!selectedRange) throw new Error("Missing selected test sentence");
        const batchStart = Math.floor(selectedIndex / 2) * 2;
        const batch = sentenceParts.slice(batchStart, batchStart + 2);
        const orderedRanges = [
          selectedRange,
          ...batch.filter(
            (range) =>
              range.start !== selectedRange.start ||
              range.end !== selectedRange.end,
          ),
        ];
        const sentenceEvents = orderedRanges.map((range) => ({
          type: "sentence",
          ...range,
          answer: answerFor(range),
        }));
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              const encoder = new TextEncoder();
              const finish = () => {
                for (const event of sentenceEvents.slice(1)) {
                  controller.enqueue(
                    encoder.encode(JSON.stringify(event) + "\n"),
                  );
                }
                controller.enqueue(
                  encoder.encode(
                    JSON.stringify({ type: "complete", allowance }) + "\n",
                  ),
                );
                controller.close();
              };
              controller.enqueue(
                encoder.encode(JSON.stringify(sentenceEvents[0]) + "\n"),
              );
              browser.__releaseSentenceStream = () => {
                if (mode === "error" || mode === "busy") {
                  controller.enqueue(
                    encoder.encode(
                      JSON.stringify({
                        type: "error",
                        allowance: {
                          ...allowance,
                          remaining: 30,
                        },
                        ...(mode === "busy" ? { providerBusy: true } : {}),
                      }) + "\n",
                    ),
                  );
                  controller.close();
                } else {
                  finish();
                }
              };
              if (mode === "immediate")
                browser.__releaseSentenceStream();
            },
          }),
          { headers: { "content-type": "application/x-ndjson" } },
        );
      };
    },
    {
      permission: consent,
      mode: options.stream,
      contextualGarden: options.contextualGarden ?? false,
      contextualGrune: options.contextualGrune ?? false,
      contextualStanding: options.contextualStanding ?? false,
    },
  );
  return dictionaryCalls;
}

async function openImported(page: Page, first: string) {
  await importBook(page, "Die Bank stand vor der Bank.", first);
  await page.getByText("Private title", { exact: true }).tap();
  await expect(page.locator("article")).toBeVisible();
}

async function tapWord(page: Page, text: string) {
  const word = page.locator("article p").first().getByText(text, { exact: true });
  await word.tap();
  await word.tap();
}

async function hold(page: Page, text: string) {
  const word = page.locator("article p").first().getByText(text, { exact: true });
  const box = (await word.boundingBox())!;
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: box.x + 3, y: box.y + 3 }],
  });
  await page.waitForTimeout(600);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(page.getByRole("tab", { name: "Vocabulary" })).toBeVisible();
}

test("AI-35–37 · selected sentence streams first and its neighbor reuses the completed batch", async ({
  page,
}) => {
  await setup(page, { stream: "paused" });
  await page.goto("/");
  await openImported(page, paragraph);
  await hold(page, "Sie");

  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Hints" }).tap();
  await expect(
    dialog.getByText("Hint for the selected sentence."),
  ).toBeVisible();
  await expect(dialog.getByRole("status")).toContainText(
    "Preparing reading help",
  );
  await dialog.getByRole("tab", { name: "Translation" }).tap();
  await expect(
    dialog.getByText("Translation of the selected sentence."),
  ).toBeVisible();
  const selected = await page.locator("article").evaluate((article) =>
    Array.from(article.querySelectorAll(".selected"))
      .map((node) => node.textContent)
      .join(""),
  );
  expect(selected).toBe("Sie war leer.");
  expect(
    await page.evaluate(
      () => (window as SentenceWindow).__sentenceRequests?.length ?? 0,
    ),
  ).toBe(1);

  const request = await page.evaluate(
    () => (window as SentenceWindow).__sentenceRequests?.[0],
  );
  expect(request?.accept).toBe("application/x-ndjson");
  expect(request?.body).toEqual({
    paragraph,
    selection: null,
    sentence: ranges(paragraph)[1],
  });
  expect(Object.keys(request!.body).sort()).toEqual([
    "paragraph",
    "selection",
    "sentence",
  ]);
  expect(JSON.stringify(request)).not.toContain("Private title");

  await page.evaluate(
    () => (window as SentenceWindow).__releaseSentenceStream?.(),
  );
  await expect(
    dialog.getByRole("tab", { name: "Hints" }),
  ).toBeVisible();
  await dialog.getByRole("tab", { name: "Hints" }).tap();
  await expect(dialog.getByText("Hint for the selected sentence.")).toBeVisible();
  await page.getByLabel("Close", { exact: true }).tap();

  await hold(page, "Er");
  await page.getByRole("dialog").getByRole("tab", { name: "Translation" }).tap();
  await expect(
    page.getByRole("dialog").getByText("Translation of the first sentence."),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as SentenceWindow).__sentenceRequests?.length ?? 0,
    ),
  ).toBe(1);
  await page.getByLabel("Close", { exact: true }).tap();
  await hold(page, "Sie");
  expect(
    await page.evaluate(
      () => (window as SentenceWindow).__sentenceRequests?.length ?? 0,
    ),
  ).toBe(1);
});

test("AI-35 · reopening the same sentence during a stream coalesces without another request", async ({
  page,
}) => {
  await setup(page, { stream: "paused" });
  await page.goto("/");
  await openImported(page, paragraph);
  await hold(page, "Er");
  await page.getByRole("dialog").getByRole("tab", { name: "Hints" }).tap();
  await expect(page.getByRole("dialog").getByText("Hint for the first sentence.")).toBeVisible();
  await page.getByLabel("Close", { exact: true }).tap();

  await hold(page, "Er");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Translation" }).tap();
  expect(
    await page.evaluate(
      () => (window as SentenceWindow).__sentenceRequests?.length ?? 0,
    ),
  ).toBe(1);
  await page.evaluate(
    () => (window as SentenceWindow).__releaseSentenceStream?.(),
  );
  await expect(
    dialog.getByText("Translation of the first sentence."),
  ).toBeVisible();
  await expect(dialog.getByText(/Preparing reading help/)).toHaveCount(0);
  expect(
    await page.evaluate(
      () => (window as SentenceWindow).__sentenceRequests?.length ?? 0,
    ),
  ).toBe(1);
});

test("AI-37 · switching to the pending neighbor reuses one stream, then both reload from the same cache", async ({ page }) => {
  await setup(page, { stream: "paused" });
  await page.goto("/");
  await openImported(page, paragraph);
  await hold(page, "Er");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Hints" }).tap();
  await expect(dialog.getByText("Hint for the first sentence.")).toBeVisible();
  await page.getByLabel("Close", { exact: true }).tap();
  await hold(page, "Sie");
  await dialog.getByRole("tab", { name: "Translation" }).tap();
  await expect(dialog.getByText("Preparing reading help…")).toBeVisible();
  await expect(dialog.getByText("Translation of the first sentence.")).toHaveCount(0);
  expect(await page.evaluate(() => (window as SentenceWindow).__sentenceRequests?.length ?? 0)).toBe(1);
  await page.evaluate(() => (window as SentenceWindow).__releaseSentenceStream?.());
  await expect(dialog.getByText("Translation of the selected sentence.")).toBeVisible();
  await expect(dialog.getByText("Preparing reading help…")).toHaveCount(0);
  await expect(dialog).toContainText("29 of 30");
  expect(await page.evaluate(() => (window as SentenceWindow).__sentenceRequests?.length ?? 0)).toBe(1);
  const cacheCount = await page.evaluate(() => Object.keys(sessionStorage).filter(key => key.endsWith(".sentence-v4")).length);
  expect(cacheCount).toBe(1);
  await page.reload();
  await page.getByText("Private title", { exact: true }).tap();
  await hold(page, "Er");
  await dialog.getByRole("tab", { name: "Translation" }).tap();
  await expect(dialog.getByText("Translation of the first sentence.")).toBeVisible();
  expect(await page.evaluate(() => (window as SentenceWindow).__sentenceRequests?.length ?? 0)).toBe(0);
  await page.getByLabel("Close", { exact: true }).tap();
  await hold(page, "Sie");
  await dialog.getByRole("tab", { name: "Translation" }).tap();
  await expect(dialog.getByText("Translation of the selected sentence.")).toBeVisible();
  expect(await page.evaluate(() => (window as SentenceWindow).__sentenceRequests?.length ?? 0)).toBe(0);
});

test("AI-34 · switching to an outside batch while a lookup is pending requires an explicit lookup", async ({ page }) => {
  await setup(page, { stream: "paused" });
  await page.goto("/");
  const outsideBatchParagraph = `${paragraph} Dann ging sie fort.`;
  await openImported(page, outsideBatchParagraph);
  await hold(page, "Er");
  const dialog = page.getByRole("dialog");
  const requests = () => page.evaluate(() => (window as SentenceWindow).__sentenceRequests ?? []);
  await expect.poll(async () => (await requests()).length).toBe(1);
  await page.getByLabel("Close", { exact: true }).tap();
  await hold(page, "Dann");
  await expect(dialog.getByText("Preparing reading help…")).toBeVisible();
  await expect(dialog.locator(".excerpt")).toHaveText("Dann ging sie fort.");
  await dialog.getByRole("tab", { name: "Translation" }).tap();
  await expect(
    dialog.getByText("Translation of the first sentence."),
  ).toHaveCount(0);
  await page.evaluate(() => (window as SentenceWindow).__releaseSentenceStream?.());
  await expect(dialog.getByRole("button", { name: "Get help", exact: true })).toBeVisible();
  expect(await requests()).toHaveLength(1);
  await dialog.getByRole("tab", { name: "Hints" }).tap();
  await expect(dialog.getByRole("button", { name: "Get help", exact: true })).toBeVisible();
  expect(await requests()).toHaveLength(1);
  await dialog.getByRole("button", { name: "Get help", exact: true }).tap();
  await expect.poll(async () => (await requests()).length).toBe(2);
  expect((await requests())[1].body.sentence).toEqual(
    ranges(outsideBatchParagraph)[2],
  );
  await page.evaluate(() => (window as SentenceWindow).__releaseSentenceStream?.());
  await expect(dialog.getByText("Hint for the selected sentence.")).toBeVisible();
});

test("DICT-9 · compact entry expands alternatives and tapped filler/late words remain in sentence vocabulary", async ({
  page,
}) => {
  const text =
    "Der Mann trug eine alte schwere braune Flasche plötzlich durch den dunklen Garten.";
  const dictionaryCalls = await setup(page, {
    stream: "immediate",
    contextualGarden: true,
  });
  await page.goto("/");
  await openImported(page, text);

  await tapWord(page, "Garten");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("German dictionary")).toBeVisible();
  await expect(dialog.getByText("garden", { exact: true })).toBeVisible();
  await expect(dialog.getByText("a garden plot", { exact: true })).toBeHidden();
  await expect(dialog.locator(".dictionary-attribution")).toHaveCount(1);
  await expect(
    dialog.getByRole("link", { name: "Wiktionary via Kaikki" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: "CC BY-SA 4.0" }),
  ).toBeVisible();
  await expect(dialog.getByText(/dump|extracted/)).toHaveCount(0);
  await dialog.getByText("More", { exact: true }).tap();
  await expect(
    dialog.getByText("a garden plot", { exact: true }),
  ).toBeVisible();
  await dialog.getByLabel("Close", { exact: true }).tap();

  await tapWord(page, "Der");
  await expect(dialog.getByLabel("German dictionary")).toBeVisible();
  await dialog.getByLabel("Close", { exact: true }).tap();
  await hold(page, "Der");
  await expect.poll(() => dictionaryCalls.length).toBeGreaterThanOrEqual(8);
  await expect(
    dialog.locator(".dictionary-card").filter({ hasText: "der Garten" }),
  ).toHaveCount(1);
  await expect(dialog.locator(".sentence-vocabulary .dictionary-attribution")).toHaveCount(1);
  await expect(dialog.locator(".result strong, .contextual-vocabulary-row strong")).toHaveCount(0);
  await expect(dialog.getByText("a garden plot", { exact: true })).toBeVisible();
  await dialog
    .locator(".dictionary-card")
    .filter({ hasText: "der Garten" })
    .getByText("More", { exact: true })
    .tap();
  await expect(dialog.getByText("garden", { exact: true })).toBeVisible();
  await expect(
    dialog
      .locator(".dictionary-card")
      .filter({ hasText: "fixture meaning for Der" }),
  ).toHaveCount(1);
  expect(dictionaryCalls).toContain("Der");
  expect(dictionaryCalls).toContain("Garten");
  expect(dictionaryCalls).not.toContain("eine");
  expect(dictionaryCalls).not.toContain("durch");
  expect(dictionaryCalls.length).toBeLessThanOrEqual(8);
  const posts = await page.evaluate(() =>
    (window as SentenceWindow).__sentenceRequests?.length ?? 0,
  );
  expect(posts).toBe(1);
});

test("DICT-9 · the same word and sentence entry share a flat row and no line before More", async ({ page }, info) => {
  await setup(page, { stream: "immediate" });
  await page.goto("/");
  await openImported(page, "Der Garten ist schön.");
  const dialog = page.getByRole("dialog");
  const row = dialog.locator(".dictionary-card").filter({ hasText: "der Garten" });
  const styles = async () => row.evaluate(el => {
    const css = (selector: string) => getComputedStyle(el.querySelector(selector)!);
    const root = getComputedStyle(el);
    return { padding: root.padding, background: root.backgroundColor, radius: root.borderRadius, inlineBorder: root.borderInlineStartWidth, lemmaSize: css(".definition strong").fontSize, posSize: css(".definition small").fontSize, senseSize: css(".dictionary-sense").fontSize, formSize: css(".dictionary-forms").fontSize, moreBorder: css(".dictionary-more").borderTopWidth, moreMargin: css(".dictionary-more").marginTop };
  });
  await tapWord(page, "Garten");
  await expect(row.getByText("garden", { exact: true })).toBeVisible();
  const word = await styles();
  expect(word).toMatchObject({ background: "rgba(0, 0, 0, 0)", radius: "0px", inlineBorder: "0px", moreBorder: "0px" });
  await expect(dialog.locator(".dictionary-attribution")).toHaveCount(1);
  await page.screenshot({path: info.outputPath("word-help.png")});
  await row.getByText("More", { exact: true }).tap();
  await expect(row.getByText("a garden plot", { exact: true })).toBeVisible();
  await dialog.getByLabel("Close", { exact: true }).tap();
  await hold(page, "Garten");
  await expect(row.getByText("garden", { exact: true })).toBeVisible();
  expect(await styles()).toEqual(word);
  await expect(dialog.locator(".dictionary-attribution")).toHaveCount(1);
  await page.screenshot({path: info.outputPath("sentence-help.png")});
  await row.getByText("More", { exact: true }).tap();
  await expect(row.getByText("a garden plot", { exact: true })).toBeVisible();
});

test("DICT-9 · dictionary and contextual vocabulary share one grouped list and one truthful source footer", async ({
  page,
}) => {
  await setup(page, { stream: "immediate", contextualStanding: true });
  await page.goto("/");
  await openImported(page, "Die Schwester kann stehen.");
  await hold(page, "Schwester");

  const dialog = page.getByRole("dialog");
  const dictionaryRow = dialog
    .locator(".sentence-vocabulary .dictionary-card")
    .filter({ hasText: "die Schwester" });
  const contextualRow = dialog.locator(".contextual-vocabulary-row");
  await expect(dictionaryRow).toHaveCount(1);
  await expect(dictionaryRow).toContainText("noun");
  await expect(dictionaryRow).toContainText("plural: Schwestern");
  await expect(dictionaryRow).toContainText("a sister");
  await expect(contextualRow).toContainText("stehen");
  await expect(contextualRow).toContainText("to stand");
  await expect(contextualRow).toContainText("to remain on one's feet");
  await expect(dictionaryRow).toHaveClass(/vocabulary-row/);
  await expect(contextualRow).toHaveClass(/vocabulary-row/);
  await expect(
    dictionaryRow.locator(".definition strong", { hasText: "die Schwester" }),
  ).toHaveCount(1);
  const rowStyles = await Promise.all(
    [dictionaryRow, contextualRow].map((row) =>
      row.evaluate((element) => {
        const style = getComputedStyle(element);
        return [style.fontFamily, style.fontSize, style.paddingBlock];
      }),
    ),
  );
  expect(rowStyles[0]).toEqual(rowStyles[1]);
  const source = dialog.locator(".sentence-vocabulary .dictionary-attribution");
  await expect(source).toHaveCount(1);
  await expect(source).toContainText("Dictionary source");
  await expect(source.getByRole("link", { name: "Wiktionary via Kaikki" })).toHaveAttribute(
    "href",
    "https://kaikki.org/dictionary/German/",
  );
  await expect(source.getByRole("link", { name: "CC BY-SA 4.0" })).toHaveAttribute(
    "href",
    "https://creativecommons.org/licenses/by-sa/4.0/",
  );
  await expect(source).toContainText("Contextual meanings are selected with AI");
  await expect(source.getByText("Source and license")).toBeVisible();
  await expect(source.getByText(/dump|extracted/)).toHaveCount(0);
});

test("HELP-7 · sheet expands by keyboard or upward drag and collapses before closing", async ({
  page,
}) => {
  await setup(page, { stream: "immediate" });
  await page.goto("/");
  await openImported(page, paragraph);
  await hold(page, "Er");

  const dialog = page.getByRole("dialog");
  const toggle = dialog.locator(".handle");
  await expect(toggle).toHaveAttribute("aria-label", "Expand sheet");
  const collapsedHeight = (await dialog.boundingBox())!.height;
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(dialog.getByRole("button", { name: "Close" })).toBeVisible();
  await expect(dialog.locator(".content")).toHaveCSS("overflow-y", "auto");
  expect((await dialog.boundingBox())!.height).toBeGreaterThan(collapsedHeight);
  await expect(toggle).toBeFocused();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  const handle = dialog.getByRole("button", { name: "Expand sheet" });
  const bounds = (await handle.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y - 100, { steps: 4 });
  await page.mouse.up();
  await expect(dialog.getByRole("button", { name: "Collapse sheet" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );

  const expandedHandle = dialog.getByRole("button", { name: "Collapse sheet" });
  const expandedBounds = (await expandedHandle.boundingBox())!;
  await page.mouse.move(
    expandedBounds.x + expandedBounds.width / 2,
    expandedBounds.y + expandedBounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    expandedBounds.x + expandedBounds.width / 2,
    expandedBounds.y + expandedBounds.height / 2 + 100,
    { steps: 4 },
  );
  await page.mouse.up();
  await expect(dialog.getByRole("button", { name: "Expand sheet" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );

  const collapsedHandle = dialog.getByRole("button", { name: "Expand sheet" });
  const collapsedBounds = (await collapsedHandle.boundingBox())!;
  await page.mouse.move(
    collapsedBounds.x + collapsedBounds.width / 2,
    collapsedBounds.y + collapsedBounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    collapsedBounds.x + collapsedBounds.width / 2,
    collapsedBounds.y + collapsedBounds.height / 2 + 100,
    { steps: 4 },
  );
  await page.mouse.up();
  await expect(dialog).toBeHidden();
  await expect(page.locator("article")).toBeFocused();
});

test("DICT-9 · adjective and common-noun defaults use sentence context", async ({
  page,
}) => {
  await setup(page, { stream: "immediate" });
  await page.goto("/");
  await openImported(page, "Die grüne Bahn fährt am Zug vorbei.");

  await tapWord(page, "grüne");
  let dialog = page.getByRole("dialog");
  let card = dialog.getByLabel("German dictionary");
  await expect(card.locator(".dictionary-entry > .definition strong")).toHaveText("grün");
  await expect(card.locator(".dictionary-entry > .definition small")).toHaveText("adjective");
  await expect(card.locator(".dictionary-sense")).toHaveText("green");
  await dialog.getByLabel("Close", { exact: true }).tap();

  await tapWord(page, "Zug");
  dialog = page.getByRole("dialog");
  card = dialog.getByLabel("German dictionary");
  await expect(card.locator(".dictionary-entry > .definition strong")).toHaveText("Zug");
  await expect(card.locator(".dictionary-entry > .definition small")).toHaveText("noun");
  await expect(card.locator(".dictionary-sense")).toHaveText("a train");
  await expect(card.locator(".dictionary-entry > .dictionary-forms").first()).toContainText("der");
  await expect(card.locator(".dictionary-entry > .dictionary-forms").first()).toContainText("Züge");
});

test("DICT-9 · contextual preferred sense wins and overlapping dictionary entries render once", async ({
  page,
}) => {
  const text = "Die grüne Bahn und grüner Rasen sind schön.";
  await setup(page, { stream: "immediate", contextualGrune: true });
  await page.goto("/");
  await openImported(page, text);
  await hold(page, "Die");

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("tab", { name: "Vocabulary" })).toBeVisible();
  const greenCards = dialog.locator(".dictionary-card").filter({
    hasText: /green/,
  });
  await expect(greenCards).toHaveCount(1);
  await expect(greenCards.locator(".dictionary-entry > .definition small")).toHaveText("adjective");
  await expect(greenCards.locator(".dictionary-sense")).toHaveText(
    "green in color",
  );
});

test("DICT-9 · contextual sense updates the selected word card without rerender loops", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    if (/Maximum update depth|Too many re-renders/.test(error.message))
      errors.push(error.message);
  });
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      /Maximum update depth|Too many re-renders/.test(message.text())
    )
      errors.push(message.text());
  });
  await setup(page, {
    stream: "immediate",
    contextualGarden: true,
  });
  await page.goto("/");
  await openImported(
    page,
    "Der Mann trug eine alte schwere braune Flasche plötzlich durch den dunklen Garten.",
  );
  await hold(page, "Garten");
  const sentenceDialog = page.getByRole("dialog");
  await expect.poll(() =>
    page.evaluate(
      () => (window as SentenceWindow).__sentenceRequests?.length ?? 0,
    ),
  ).toBe(1);
  await expect(sentenceDialog.getByRole("status")).toHaveCount(0);
  await page.getByLabel("Close", { exact: true }).tap();
  await tapWord(page, "Garten");
  const dialog = page.getByRole("dialog");
  const gardenCard = dialog
    .locator(".dictionary-card")
    .filter({ hasText: "der Garten" })
    .first();
  await expect(gardenCard.locator(".dictionary-sense")).toHaveText("garden");
  await dialog.getByRole("button", { name: "Optional contextual AI" }).tap();
  await expect(dialog.locator(".result strong")).toHaveText(["der Garten"]);
  await expect(gardenCard.locator(".dictionary-sense")).toHaveText(
    "a garden plot",
  );
  await page.waitForTimeout(100);
  expect(errors).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as SentenceWindow).__sentenceRequests?.length ?? 0,
    ),
  ).toBe(1);
});

test("AI-35 · mid-stream failure is not cached and free dictionary vocabulary survives quota exhaustion", async ({
  page,
}) => {
  await setup(page, { stream: "error" });
  await page.goto("/");
  await openImported(page, paragraph);
  await hold(page, "Sie");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Translation" }).tap();
  await expect(
    dialog.getByText("Translation of the selected sentence."),
  ).toBeVisible();
  await page.evaluate(
    () => (window as SentenceWindow).__releaseSentenceStream?.(),
  );
  await expect(dialog.getByRole("alert")).toContainText(
    "Couldn’t get a complete explanation",
  );
  await expect(dialog.getByRole("alert")).not.toContainText(paragraph);
  const cacheKeys = await page.evaluate(() =>
    Object.keys(sessionStorage).filter((key) => key.endsWith(".sentence-v4")),
  );
  expect(cacheKeys).toEqual([]);
  await page.getByLabel("Close", { exact: true }).tap();
  await hold(page, "Sie");
  await expect(dialog.getByRole("alert")).toContainText(
    "Couldn’t get a complete explanation",
  );
  await expect(
    dialog.getByText("Translation of the selected sentence."),
  ).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Retry lookup" })).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as SentenceWindow).__sentenceRequests?.length ?? 0,
    ),
  ).toBe(1);
  await dialog.getByRole("button", { name: "Retry lookup" }).tap();
  await expect.poll(() =>
    page.evaluate(
      () => (window as SentenceWindow).__sentenceRequests?.length ?? 0,
    ),
  ).toBe(2);
  await page.evaluate(
    () => (window as SentenceWindow).__releaseSentenceStream?.(),
  );
  await expect(dialog.getByRole("alert")).toContainText(
    "Couldn’t get a complete explanation",
  );
});

test("AI-35 · reopened busy stream remains cooled down without retrying", async ({
  page,
}) => {
  await setup(page, { stream: "busy" });
  await page.goto("/");
  await openImported(page, paragraph);
  await hold(page, "Sie");
  await page.getByLabel("Close", { exact: true }).tap();
  await hold(page, "Sie");
  const dialog = page.getByRole("dialog");
  await page.evaluate(
    () => (window as SentenceWindow).__releaseSentenceStream?.(),
  );
  await expect(dialog.getByRole("alert")).toContainText(
    "The AI service is busy",
  );
  await expect(dialog.getByRole("button", { name: "Retry lookup" })).toHaveCount(
    0,
  );
  await page.getByLabel("Close", { exact: true }).tap();
  await hold(page, "Sie");
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "The AI service is busy",
  );
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "Retry lookup" }),
  ).toHaveCount(0);
  for (const name of ["Hints", "Translation", "Vocabulary"])
    await page.getByRole("dialog").getByRole("tab", { name }).tap();
  expect(
    await page.evaluate(
      () => (window as SentenceWindow).__sentenceRequests?.length ?? 0,
    ),
  ).toBe(1);
});

test("DICT-9 · sentence vocabulary stays available when the AI allowance is exhausted", async ({
  page,
}) => {
  const dictionaryCalls = await setup(page, {
    stream: "immediate",
    quota: { remaining: 0, code: "personal" },
  });
  await page.goto("/");
  await openImported(page, paragraph);
  await hold(page, "Sie");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toContainText("30 lookups");
  await expect.poll(() => dictionaryCalls.length).toBeGreaterThan(0);
  await expect(dialog.locator(".dictionary-card").first()).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as SentenceWindow).__sentenceRequests?.length ?? 0,
    ),
  ).toBe(0);
});
