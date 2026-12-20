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
  page.on("request", (request) => requests.push(request.method()));
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (await chooser).setFiles("public/sample.epub");
  const lights = page
    .locator("article [data-start]")
    .getByText("Licht", { exact: true });
  await lights.first().tap();
  expect(requests).toEqual([]);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeHidden();
  await lights.nth(1).tap();
  await expect(dialog).toBeHidden();
  await lights.nth(1).tap();
  await expect(dialog).toContainText("Local demo");
  await expect(dialog.getByText("Vocab")).toHaveCount(0);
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
  const imported = page.getByRole("button", { name: /Imported EPUB/ });
  await expect(imported).toContainText("Continue reading");
  await page.reload();
  await imported.tap();
  await expect(page.locator("footer small")).toHaveText(/^2 /);
  await page.reload();
  await page.getByRole("button", { name: /German sample/ }).tap();
  await expect(page.locator("footer small")).toHaveText(/^1 /);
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
  await page.getByText("Original paragraph").tap();
  await expect(page.locator("dialog .original p")).toHaveText(
    await page.locator("article p").nth(2).innerText(),
  );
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

test("sample reveals help on request and keeps the page still", async ({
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
  for (const word of [
    verb,
    page.locator("article p").nth(1).getByText("ein", { exact: true }),
  ]) {
    await word.tap();
    await word.tap();
    await expect(dialog.getByText("einsteigen", { exact: true })).toBeVisible();
    await dialog.getByText("English").tap();
    await expect(dialog).toContainText("to get on");
    await capture("Word");
    await page.touchscreen.tap(100, 80);
    await expect(dialog).toBeHidden();
  }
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
  await expect(dialog.getByText("Vocab")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.locator("article .selected")).toHaveText(
    "Er stieg in den Zug ein.",
  );
  await capture("Vocab");
  const sheetTop = (await dialog.boundingBox())!.y;
  await dialog.getByText("Show more words").tap();
  await expect(dialog.getByText("in", { exact: true })).toBeVisible();
  await dialog.getByText("Hints").tap();
  await expect(dialog.getByText(/Infinitiv/)).toHaveCount(0);
  await dialog.getByText("Another hint").tap();
  await expect(dialog.getByText(/Infinitiv/)).toBeVisible();
  await capture("Hints");
  await dialog.getByText("Translation").tap();
  await expect(dialog.getByText("He got on the train.")).toBeVisible();
  await dialog.getByText("Original paragraph").tap();
  await capture("Translation");
  expect((await dialog.boundingBox())!.y).toBe(sheetTop);
  await dialog.getByRole("button", { name: "Close" }).tap();
  expect(await verb.boundingBox()).toEqual(pos);
  await page.getByRole("button", { name: "Reading controls" }).tap();
  await page.getByRole("button", { name: "Paragraph help", exact: true }).tap();
  await expect(dialog.getByText("Vocab")).toHaveAttribute(
    "aria-selected",
    "true",
  );
});
test("library launch and sample resume after reflow", async ({ page }) => {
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
    page.getByText("Continue reading", { exact: false }),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 568 });
  await page.reload();
  await page.getByText("Das letzte Licht").tap();
  await expect(page.locator("article [data-start]").nth(word)).toBeInViewport();
});

test("reader controls select the exact visible occurrence only on confirmation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await page.getByText("Das letzte Licht").tap();
  const controls = page.getByRole("button", { name: "Reading controls" });
  await controls.press("Enter");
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
  await controls.tap();
  await expect(words.getByRole("option").first()).not.toHaveText("1. Am");
  await expect(page.locator("footer small")).toHaveText(/^2 /);
});
