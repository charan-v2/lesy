import { engineFixture } from "./engineFixture";
import { test, expect, type Page } from "@playwright/test";
import { splitFixture } from "./splitFixture";
async function pick(page: Page, buffer: Buffer) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (
    await chooser
  ).setFiles({ name: "inseln.epub", mimeType: "application/epub+zip", buffer });
}
test("split NCX and printed targets resolve by evidence, never numeric order", async ({
  page,
}) => {
  await page.goto("/");
  await pick(page, await splitFixture());
  await page.getByLabel("Table of contents").tap();
  await expect(page.locator(".chapters button")).toHaveCount(14, {
    timeout: 1000,
  });
  await page.locator(".chapters").getByText("Kapitel 1", { exact: true }).tap();
  await expect(page.getByText("Insel1", { exact: true })).toBeInViewport();
  await expect(page.locator(".printed-link")).toHaveCount(14);
});
test("ambiguous duplicate headings remain unresolved", async ({ page }) => {
  await page.goto("/");
  await pick(page, await splitFixture(true));
  await page.getByLabel("Table of contents").tap();
  await expect(page.locator(".chapters button")).toHaveCount(13, {
    timeout: 1000,
  });
  await expect(
    page.locator(".chapters").getByText("Kapitel 1", { exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".printed-link")).toHaveCount(13);
});

async function openExperiment(page: Page) {
  await page.goto("/");
  await page.getByRole("checkbox", { name: /Foliate/ }).check();
  await pick(page, await splitFixture());
  return publication(page);
}
async function publication(page: Page) {
  await expect(page.locator("foliate-paginator")).toHaveCount(1);
  await expect.poll(() => page.frames().length).toBe(2);
  const frame = page.frames()[1];
  await expect(frame.locator("article")).toBeVisible();
  return frame;
}
test("Foliate confines resources and preserves emphasis, touch selection and demo tabs", async ({
  page,
}) => {
  const errors: string[] = [],
    outbound: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("request", (request) => {
    const u = new URL(request.url());
    if (
      u.hostname === "example.invalid" ||
      u.pathname.startsWith("/api/") ||
      request.method() !== "GET"
    )
      outbound.push(u.hostname);
  });
  await page.route("https://example.invalid/**", (route) => route.abort());
  const frame = await openExperiment(page);
  expect(await (await frame.frameElement()).getAttribute("sandbox")).toBe(
    "allow-same-origin",
  );
  await expect(
    frame.locator('meta[http-equiv="Content-Security-Policy"]'),
  ).toHaveAttribute("content", /default-src 'none'; script-src 'none'/);
  await expect(
    frame.locator("script,iframe,object,body[data-ran],[onclick]"),
  ).toHaveCount(0);
  await expect(frame.getByText("Wind", { exact: true })).toHaveCSS(
    "font-style",
    "italic",
  );
  await expect(frame.locator("p").first()).toHaveCSS("text-align", "center");
  await expect(frame.locator("img")).toHaveCount(1);
  await expect(frame.getByAltText("Sonne")).toHaveJSProperty(
    "naturalWidth",
    36,
  );
  const word = frame.getByText("stieg", { exact: true });
  const rect = (await word.boundingBox())!;
  const x = rect.x + 6,
    y = rect.y + 6;
  await page.touchscreen.tap(x, y);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.touchscreen.tap(x, y);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("einsteigen");
  await expect(word).toHaveClass(/selected/);
  await page.getByLabel("Close").tap();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
  });
  await expect(dialog.getByRole("tab")).toHaveCount(3);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(dialog).toContainText("einsteigen");
  await dialog.getByRole("tab", { name: "Hints" }).tap();
  await expect(dialog.getByRole("tabpanel")).toBeVisible();
  await dialog.getByRole("tab", { name: "Translation" }).tap();
  await expect(dialog.getByRole("tabpanel")).toContainText("train");
  await page.getByLabel("Close").tap();
  expect(outbound).toEqual([]);
  expect(errors).toEqual([]);
});
test("Foliate blank swipe, printed links, chapter breaks, resize and local resume", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const f = await openExperiment(page);
  const indicator = page.locator("footer small");
  const box = (await page.locator(".frame").boundingBox())!;
  const session = await page.context().newCDPSession(page);
  const y = box.y + box.height * 0.85;
  expect(
    await f.evaluate(
      ({ y }) => !document.elementFromPoint(250, y)?.closest("[data-index]"),
      { y: y - box.y },
    ),
  ).toBe(true);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 300, y }],
  });
  for (const x of [265, 180, 90, 75]) {
    await page.waitForTimeout(40);
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y }],
    });
  }
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(indicator).toHaveText(/^2 /);
  await page.waitForTimeout(180);
  const top = async (text: string) => {
    const rect = (await f
      .getByText(text, { exact: true })
      .last()
      .boundingBox())!;
    expect(Math.abs(rect.y - box.y)).toBeLessThan(10);
    expect(rect.x).toBeGreaterThanOrEqual(box.x - 1);
    expect(rect.x).toBeLessThan(box.x + box.width);
  };
  await top("Contents");
  await f.getByRole("link", { name: "Kapitel 6", exact: true }).tap();
  await expect(page.locator("#running-chapter")).toHaveText("Kapitel 6");
  const chapter = (await f
    .locator("h2")
    .filter({ hasText: "Kapitel 6" })
    .boundingBox())!;
  expect(Math.abs(chapter.x - box.x)).toBeLessThan(1);
  expect(Math.abs(chapter.y - box.y)).toBeLessThan(1);
  await page.getByLabel("Next page").tap();
  await top("Südufer");
  await page.waitForTimeout(140);
  await page.getByLabel("Previous page").tap();
  await page.waitForTimeout(140);
  const toc = page.getByLabel("Table of contents");
  await toc.tap();
  await expect(page.locator(".chapters button")).toHaveCount(14);
  await expect(page.locator(".chapters [aria-current]")).toContainText(
    "Kapitel 6",
  );
  await page.locator(".chapters").getByText("Kapitel 1", { exact: true }).tap();
  async function chapterVisible(frame: typeof f) {
    const rect = (await frame
      .getByText("Insel1", { exact: true })
      .boundingBox())!;
    const view = (await page.locator(".frame").boundingBox())!;
    return (
      Math.abs(rect.x - view.x) < 1 &&
      rect.y >= view.y &&
      rect.y < view.y + view.height
    );
  }
  await expect.poll(() => chapterVisible(f)).toBe(true);
  await page.setViewportSize({ width: 321, height: 568 });
  await expect.poll(() => chapterVisible(f)).toBe(true);
  await page.getByLabel("Lesy library").tap();
  await page.reload();
  await page.getByText("Inselwege").tap();
  const reopened = await publication(page);
  await expect.poll(() => chapterVisible(reopened)).toBe(true);
  await expect(page.locator("#running-chapter")).toHaveText("Kapitel 1");
  await page.getByRole("button", { name: "Reading controls" }).tap();
  await page.getByText("Use text reader").tap();
  await expect(
    page.locator("article").getByText("Insel1", { exact: true }),
  ).toBeInViewport();
  await page.getByLabel("Lesy library").tap();
  await page.reload();
  await page.getByText("Inselwege").tap();
  await expect(
    page.locator("article").getByText("Insel1", { exact: true }),
  ).toBeInViewport();
  expect(errors).toEqual([]);
});
test("Foliate handles a long EPUB 3, a late chapter and a backward turn after reflow", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto("/");
  await page.getByRole("checkbox", { name: /Foliate/ }).check();
  await pick(page, await engineFixture("large"));
  await expect(page.locator("foliate-paginator")).toHaveCount(1, {
    timeout: 30000,
  });
  const frame = await publication(page);
  await page.getByLabel("Table of contents").tap();
  await page.locator(".chapters").getByText("Süd").tap();
  const heading = frame.getByText("Gegenwind", { exact: true });
  await expect
    .poll(async () => parseInt(await page.locator("footer small").innerText()))
    .toBeGreaterThan(700);
  async function aligned() {
    const box = (await page.locator(".frame").boundingBox())!;
    const actual = (await heading.boundingBox())!;
    return Math.max(Math.abs(box.x - actual.x), Math.abs(box.y - actual.y));
  }
  await expect.poll(aligned).toBeLessThan(10);
  await page.setViewportSize({ width: 375, height: 667 });
  await expect.poll(aligned).toBeLessThan(10);
  const before = await page.locator("footer small").innerText();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("footer small")).not.toHaveText(before);
  await page.waitForTimeout(170);
  await page.keyboard.press("ArrowRight");
  await expect.poll(aligned).toBeLessThan(10);
});

test("switching an existing import to Foliate retains its anchor and one shelf entry", async ({
  page,
}) => {
  await page.goto("/");
  const file = await splitFixture();
  await pick(page, file);
  await page.getByLabel("Table of contents").tap();
  await page
    .locator(".chapters")
    .getByText("Kapitel 14", { exact: true })
    .tap();
  await page.getByLabel("Lesy library").tap();
  await page.getByRole("checkbox", { name: /Foliate/ }).check();
  await pick(page, file);
  const frame = await publication(page);
  await expect(page.getByLabel("Next page")).toBeDisabled();
  await expect(page.locator("#running-chapter")).toHaveText("Kapitel 14");
  await expect
    .poll(async () =>
      Math.abs(
        (await frame.getByText("Insel14", { exact: true }).boundingBox())!.x -
          (await page.locator(".frame").boundingBox())!.x,
      ),
    )
    .toBeLessThan(1);
  await page.getByLabel("Lesy library").tap();
  await expect(page.getByText("Inselwege")).toHaveCount(1);
});

test("a missing Foliate module falls back locally without losing the import", async ({
  page,
}) => {
  await page.route("**/*paginator*.js", (route) => route.abort());
  await page.goto("/");
  await page.getByRole("checkbox", { name: /Foliate/ }).check();
  await pick(page, await splitFixture());
  await expect(
    page.locator("article").getByText("Wind", { exact: true }),
  ).toBeInViewport();
  await page.getByLabel("Table of contents").tap();
  await expect(page.locator(".chapters button")).toHaveCount(14);
});
