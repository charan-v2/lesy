import { test, expect } from "@playwright/test";
test("picker recovers from invalid files and identifies the second occurrence", async ({
  page,
}) => {
  await page.goto("/");
  const picker = page.locator("input[type=file]");
  await picker.setInputFiles({
    name: "invalid.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from("bad"),
  });
  await expect(page.getByRole("alert")).toBeVisible();
  const requests: string[] = [];
  page.on("request", (request) =>
    requests.push(request.method() + " " + request.url()),
  );
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (await chooser).setFiles("public/sample.epub");
  const lights = page
    .locator("article [data-start]")
    .getByText("Licht", { exact: true });
  await lights.first().tap();
  expect(requests).toEqual(["GET " + new URL("/sample.epub", page.url()).href]);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeHidden();
  await lights.nth(1).tap();
  await expect(dialog).toBeHidden();
  await lights.nth(1).tap();
  await expect(dialog.getByLabel("German dictionary")).toBeVisible();
  await expect(dialog.getByRole("link", { name: "CC BY-SA 4.0" })).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Optional contextual AI" }),
  ).toBeVisible();
  await expect(dialog.getByRole("tab")).toHaveCount(0);
  await expect(dialog.locator(".excerpt")).toHaveText("Licht");
  await expect(lights.first()).not.toHaveClass(/selected/);
  await expect(lights.nth(1)).toHaveClass(/selected/);
  await page.getByRole("button", { name: "Close" }).tap();
  await expect(page.locator("article")).toBeFocused();
  await expect(page.locator(".selected")).toHaveCount(0);
  await expect(page.locator("article")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("footer small")).toHaveText(/^2 /);
  await page.getByLabel("Lesy library").tap();
  const builtin = page.getByRole("button", { name: /Das letzte Licht/ });
  await expect(builtin).toContainText("%");
  await expect(
    page.getByRole("region", { name: "Imported books" }).locator(".volume"),
  ).toHaveCount(0);
  await page.reload();
  await builtin.tap();
  await expect(page.locator("footer small")).toHaveText(/^2 /);
});
test("TURN-1 · text swipes cancel holds and a last-line hold selects across pages", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByText("Das letzte Licht").tap();
  const indicator = page.locator("footer small");
  await expect(indicator).toHaveText(/^1 \/ [2-9]/);
  const session = await page.context().newCDPSession(page);
  async function touch(
    type: "touchStart" | "touchMove" | "touchEnd",
    x = 0,
    y = 300,
  ) {
    await session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  }
  for (const [x, n] of [
    [300, 2],
    [90, 1],
  ]) {
    const start = await page
      .locator("article [data-start]")
      .evaluateAll((nodes, x) => {
        const target = nodes.find((node) => {
          const r = node.getBoundingClientRect();
          return (
            Math.abs(r.x + r.width / 2 - x) < 40 &&
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) ===
              node
          );
        })!;
        const rect = target.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }, x);
    await touch("touchStart", start.x, start.y);
    await touch("touchMove", 390 - x, start.y);
    await page.waitForTimeout(620);
    await expect(page.locator("dialog")).toBeHidden();
    await touch("touchEnd");
    await expect(indicator).toHaveText(new RegExp("^" + n + " /"));
    const verb = page.locator("article").getByText("stieg", { exact: true });
    if (n === 1) await expect(verb).toBeInViewport();
    else await expect(verb).not.toBeInViewport();
  }
  const last = () =>
    page.locator("article [data-start]").evaluateAll((nodes) => {
      const frame = document.querySelector(".frame")!.getBoundingClientRect();
      const visible = nodes
        .map((n) => n.getBoundingClientRect())
        .filter((r) => r.left >= frame.left - 1 && r.right <= frame.right + 1);
      const r = visible.at(-1)!;
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
  const pos = await last();
  await touch("touchStart", pos.x, pos.y);
  await page.waitForTimeout(650);
  await touch("touchEnd");
  const selected = await page.locator("article .selected").allTextContents();
  await expect(page.locator("dialog .original")).toHaveCount(0);
  await expect(page.locator("dialog .excerpt")).toHaveText(selected.join(""));
  await page.getByRole("button", { name: "Close" }).tap();
  expect(await last()).toEqual(pos);
  await expect(page.locator("article")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(indicator).toHaveText(/^2 /);
  await page.keyboard.press("ArrowLeft");
  expect(await last()).toEqual(pos);
});
test("each word fits on exactly one page on a short screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await page.getByText("Das letzte Licht").tap();
  await expect(page.locator("footer small")).toHaveText(/^1 \/ [2-9]/);
  const spans = page.locator("article [data-start]");
  const seen: number[] = [];
  do {
    seen.push(
      ...(await spans.evaluateAll((nodes) => {
        const frame = document.querySelector(".frame")!.getBoundingClientRect();
        return nodes.flatMap((n, i) => {
          const r = n.getBoundingClientRect();
          return r.left >= frame.left - 1 &&
            r.right <= frame.right + 1 &&
            r.top >= frame.top - 1 &&
            r.bottom <= frame.bottom + 1
            ? [i]
            : [];
        });
      })),
    );
    const [current, total] = (
      await page.locator("footer small").innerText()
    ).split(" / ");
    if (current === total) break;
    await expect(page.locator("article")).toBeVisible();
    await page.keyboard.press("ArrowRight");
  } while (true);
  expect(seen).toEqual(
    Array.from({ length: await spans.count() }, (_, i) => i),
  );
});

test("HELP-6 · sample dictionary is free and paragraph help stays unavailable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByText("Das letzte Licht").tap();
  const dialog = page.getByRole("dialog");
  const verb = page.getByText("stieg", { exact: true });
  const pos = await verb.boundingBox();
  const capture = async (name: string) => {
    if (process.env.LESY_CAPTURE)
      await page.screenshot({ path: "/tmp/Lesy-Library-" + name + ".png" });
  };
  await expect(page.locator("footer small")).toHaveText(/^1 \/ [2-9]/);
  await expect(page.locator("main > header")).toHaveText(
    "LesyDas letzte LichtAm Bahnhof",
  );
  await expect(page.getByRole("button", { name: "Import EPUB" })).toHaveCount(
    0,
  );
  await capture("Reading");
  const helpRequests: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/help"
    )
      helpRequests.push(request.method());
  });
  for (const word of [
    verb,
    page.locator("article p").nth(1).getByText("ein", { exact: true }),
  ]) {
    await word.tap();
    await word.tap();
    await expect(dialog.getByLabel("German dictionary")).toBeVisible();
    await expect(dialog.getByRole("link", { name: "CC BY-SA 4.0" })).toBeVisible();
    await expect(dialog).toContainText(
      "Only this word is sent to Lesy’s dictionary; the passage stays here.",
    );
    await capture("Word");
    await page.touchscreen.tap(100, 80);
    await expect(dialog).toBeHidden();
  }
  expect(helpRequests).toEqual([]);
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: pos!.x + 6, y: pos!.y + 8 }],
  });
  await page.waitForTimeout(650);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(
    dialog.getByRole("tab", { name: "Vocabulary" }),
  ).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(
    await page.locator("article").evaluate((article) =>
      Array.from(article.querySelectorAll(".selected"))
        .map((node) => node.textContent)
        .join(""),
    ),
  ).toBe("Er stieg in den Zug ein.");
  await capture("Vocab");
  const sheetTop = (await dialog.boundingBox())!.y;
  for (const tab of ["Hints", "Translation"]) {
    await dialog.getByText(tab).tap();
    await expect(dialog.getByRole("tabpanel")).toContainText(
      "Live help isn’t enabled here",
    );
    await capture(tab);
  }
  expect((await dialog.boundingBox())!.y).toBe(sheetTop);
  const position = await page.locator("footer small").innerText();
  await dialog.getByRole("button", { name: "Close" }).tap();
  await expect(page.locator("article")).toBeFocused();
  await expect(page.locator("footer small")).toHaveText(position);
});
test("LIB-2 LIB-4 · library launch and sample resume after reflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await expect(page.getByText("Das letzte Licht")).toBeVisible();
  if (process.env.LESY_CAPTURE)
    await page.screenshot({ path: "/tmp/Lesy-Library-Home.png" });
  await page.getByText("Das letzte Licht").tap();
  await expect(page.locator("article")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  const word = await page
    .locator("article [data-start]")
    .evaluateAll((nodes) => {
      const bounds = document.querySelector(".frame")!.getBoundingClientRect();
      return nodes.findIndex(
        (node) => node.getBoundingClientRect().left >= bounds.left - 1,
      );
    });
  expect(word).toBeGreaterThan(0);
  await page.getByLabel("Lesy library").tap();
  await expect(
    page.getByRole("button", { name: /Das letzte Licht/ }),
  ).toContainText(/[1-9]\d?%/);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.reload();
  await page.getByText("Das letzte Licht").tap();
  await expect(page.locator("article [data-start]").nth(word)).toBeInViewport();
});

test("HELP-4 · reader controls select the exact visible occurrence only on confirmation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await page.getByText("Das letzte Licht").tap();
  await page.getByLabel("Next page").focus();
  await page.keyboard.press("Tab");
  const sentenceHelp = page.getByRole("button", { name: "Sentence help" });
  await expect(sentenceHelp).toBeFocused();
  await sentenceHelp.press("Enter");
  const sentenceDialog = page.getByRole("dialog");
  await expect(
    sentenceDialog.getByRole("tab", { name: "Vocabulary" }),
  ).toBeVisible();
  await expect(sentenceDialog.locator(".excerpt")).toHaveText("Am Bahnhof");
  await page.keyboard.press("Escape");
  await expect(page.locator("article")).toBeFocused();
  await page.getByLabel("Next page").focus();
  await page.keyboard.press("Tab");
  await expect(sentenceHelp).toBeFocused();
  const words = page.getByRole("combobox", { name: "Word on this page" });
  await expect(words).toBeVisible();
  const choices = words.getByRole("option", { name: /\. Licht$/ });
  await expect(choices).toHaveCount(2);
  await words.selectOption((await choices.last().getAttribute("value"))!);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Word help" }).press("Enter");
  const lights = page.locator("article").getByText("Licht", { exact: true });
  await expect(lights.nth(1)).toHaveClass(/selected/);
  await expect(lights.first()).not.toHaveClass(/selected/);
  await expect(page.getByRole("tab")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("article")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await words.focus();
  await expect(words.getByRole("option").first()).not.toHaveText("1. Am");
  await expect(page.locator("footer small")).toHaveText(/^2 /);
});

test("DICT-2 · explicit misses and network failures never request AI", async ({
  page,
}) => {
  const dictionaryWords: string[] = [];
  const helpRequests: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/help"
    )
      helpRequests.push(request.method());
  });
  await page.route("**/api/dictionary", async (route) => {
    const request = route.request();
    const word = request.postDataJSON().word as string;
    dictionaryWords.push(word);
    if (word !== "stieg") return route.abort();
    return route.fulfill({
      json: {
        query: word,
        found: false,
        entries: [],
        attribution: {
          datasetVersion: "fixture",
          sourceUrl: "https://kaikki.org/dictionary/German/",
          sourceDumpDate: "2026-10-01",
          sourceExtractedDate: "2026-10-30",
          license: "CC BY-SA 4.0",
          licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
          text: "Fixture attribution",
        },
      },
    });
  });
  await page.goto("/");
  await page.getByText("Das letzte Licht").tap();
  const dialog = page.getByRole("dialog");
  const stieg = page.locator("article").getByText("stieg", { exact: true });
  await stieg.tap();
  await stieg.tap();
  await expect(dialog).toContainText("No dictionary entry found.");
  await expect(dialog.getByRole("link", { name: "CC BY-SA 4.0" })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).tap();

  const ein = page.locator("article p").nth(1).getByText("ein", { exact: true });
  await ein.tap();
  await ein.tap();
  await expect(dialog.getByRole("alert")).toContainText(
    "Dictionary unavailable.",
  );
  await dialog.getByRole("button", { name: "Try again" }).tap();
  await expect.poll(() => dictionaryWords.length).toBe(3);
  expect(dictionaryWords).toEqual(["stieg", "ein", "ein"]);
  expect(helpRequests).toEqual([]);
});
