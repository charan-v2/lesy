import { test, expect, type Page } from "@playwright/test";
import { navFixture, chapterFixture } from "./navFixture";
async function load(
  page: Page,
  kind: "breaks" | "preface" | "ncx" | "nav" | "missing" = "nav",
) {
  const file = await navFixture(kind);
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (
    await chooser
  ).setFiles({
    name: "trip.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from(await file.arrayBuffer()),
  });
  await expect(
    page.locator("article").getByText("Anfang", { exact: true }),
  ).toBeInViewport();
}
for (const kind of ["nav", "ncx"] as const)
  test(
    kind + " jumps to an inline section, restores it and jumps across chapters",
    async ({ page }) => {
      await load(page, kind);
      const open = page.getByRole("button", { name: "Table of contents" });
      const rows = page.locator(".chapters button");
      await open.tap();
      await expect(rows).toHaveCount(3);
      await expect(page.locator(".toc-source")).toHaveText(
        "From EPUB · 3 entries",
      );
      await expect(rows.first()).toHaveAttribute("aria-current", "location");
      await rows.nth(1).tap();
      const fragment = page.getByText("Sternenlicht", { exact: true });
      await expect(fragment).toBeInViewport();
      await expect(page.locator(".reader-head small")).toHaveText(
        kind === "nav" ? "Später" : "Abschnitt",
      );
      await expect(page.locator("article")).toBeFocused();
      await page.getByLabel("Lesy library").tap();
      await page.reload();
      await page.getByText("Die Reise").tap();
      await expect(fragment).toBeInViewport();
      await expect(page.locator(".reader-head small")).toHaveText(
        kind === "nav" ? "Später" : "Abschnitt",
      );
      await open.tap();
      await expect(rows.nth(1)).toHaveAttribute("aria-current", "location");
      await rows.last().tap();
      await expect(page.locator("article h2").last()).toBeInViewport();
      await open.tap();
      await expect(rows.last()).toHaveAttribute("aria-current", "location");
      await rows.first().tap();
      await expect(page.locator("footer small")).toHaveText(/^1 /);
    },
  );
test("missing contents falls back to headings", async ({ page }) => {
  await load(page, "missing");
  await page.getByLabel("Table of contents").tap();
  await page.getByRole("button", { name: "Hafen" }).tap();
  await expect(page.locator("article h2").last()).toBeInViewport();
});

test("legacy IndexedDB records preserve their saved word and get heading fallback", async ({
  page,
}) => {
  await load(page);
  await page.keyboard.press("ArrowRight");
  await page.getByLabel("Lesy library").tap();
  await expect(page.getByText("Die Reise")).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("lesy");
        req.onsuccess = () => {
          const tx = req.result.transaction("books", "readwrite");
          const store = tx.objectStore("books");
          const cursor = store.openCursor();
          cursor.onsuccess = () => {
            const entry = cursor.result!;
            const older = entry.value;
            delete older.contents;
            entry.update(older);
          };
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await page.reload();
  await page.getByText("Die Reise").tap();
  await expect(page.locator("footer small")).toHaveText(/^2 /);
  await page.getByLabel("Table of contents").tap();
  await expect(page.locator(".chapters button")).toHaveCount(2);
  await expect(page.locator(".toc-source")).toHaveText(
    "Auto-generated · 2 entries",
  );
  await page.getByRole("button", { name: "Close" }).tap();
  await expect(page.locator("footer small")).toHaveText(/^2 /);
});

test("reimport repairs a saved two-entry index and keeps the original late position", async ({
  page,
}) => {
  const file = await chapterFixture("short-nav");
  async function pick(blob: Blob) {
    const picker = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Import EPUB" }).tap();
    await (
      await picker
    ).setFiles({
      name: "walk.epub",
      mimeType: "application/epub+zip",
      buffer: Buffer.from(await blob.arrayBuffer()),
    });
    await expect(page.locator("article")).toBeVisible();
  }
  await page.goto("/");
  await pick(file);
  const open = page.getByRole("button", { name: "Table of contents" });
  const home = page.getByLabel("Lesy library");
  const chapter = (n: number) =>
    page.getByRole("button", { name: "Ort " + n, exact: true });
  const target = (n: number) =>
    page.locator("article").getByText("Station" + n, { exact: true });
  await open.tap();
  await chapter(14).tap();
  await expect(target(14)).toBeInViewport();
  const before = await page.locator("footer small").innerText();
  await home.tap();
  await expect(page.getByText("Fernwege")).toBeVisible();
  // Recreate the persisted result of the old importer. The original archive
  // isn't in IndexedDB, only text, two navigation rows and a separate bookmark.
  const id = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const req = indexedDB.open("lesy");
        req.onsuccess = () => {
          const tx = req.result.transaction("books", "readwrite");
          const cursor = tx.objectStore("books").openCursor();
          let key = "";
          cursor.onsuccess = () => {
            const entry = cursor.result!;
            key = String(entry.key);
            entry.update({
              ...entry.value,
              contents: entry.value.contents.slice(-2),
            });
          };
          tx.oncomplete = () => {
            req.result.close();
            resolve(key);
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await page.reload();
  await page.getByText("Fernwege").tap();
  await open.tap();
  await expect(page.locator(".toc-source")).toHaveText("From EPUB · 2 entries");
  await page.getByRole("button", { name: "Close" }).tap();
  await home.tap();
  await pick(file);
  await expect(page.locator("footer small")).toHaveText(before);
  await expect(target(14)).toBeInViewport();
  await home.tap();
  await page.reload();
  await expect(page.getByText("Fernwege")).toHaveCount(1);
  const ids = await page.evaluate(
    () =>
      new Promise<IDBValidKey[]>((resolve) => {
        const req = indexedDB.open("lesy");
        req.onsuccess = () => {
          const keys = req.result
            .transaction("books")
            .objectStore("books")
            .getAllKeys();
          keys.onsuccess = () => {
            req.result.close();
            resolve(keys.result);
          };
        };
      }),
  );
  expect(ids).toEqual([id]);
  await page.getByText("Fernwege").tap();
  await expect(page.locator("footer small")).toHaveText(before);
  await open.tap();
  await expect(page.locator(".toc-source")).toHaveText(
    "From EPUB · 15 entries",
  );
  await expect(chapter(14)).toHaveAttribute("aria-current", "location");
  for (const n of [1, 8, 15]) {
    await chapter(n).tap();
    await expect(target(n)).toBeInViewport();
    await open.tap();
    await expect(chapter(n)).toHaveAttribute("aria-current", "location");
  }
  await page.getByRole("button", { name: "Close" }).tap();
  await home.tap();
  await pick(await chapterFixture("short-nav", "B"));
  await expect(page.locator("footer small")).toHaveText(/^1 /);
  await home.tap();
  await expect(page.getByText("Fernwege")).toHaveCount(2);
});

test("compact reader shows only known chapters and offers non-swipe controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await load(page, "preface");
  const open = page.getByRole("button", { name: "Table of contents" });
  const chapter = page.locator(".reader-head small");
  await expect(chapter).toHaveCount(0);
  await expect(page.locator("footer")).toHaveText(/^1 \/ \d+$/);
  await expect(page.locator("footer button")).toHaveCount(2);
  const count = await page.locator("footer small").boundingBox();
  expect(Math.abs(count!.x + count!.width / 2 - 160)).toBeLessThan(1);
  await open.tap();
  await expect(page.locator(".chapters [aria-current]")).toHaveCount(0);
  const view = page.getByRole("dialog", { name: "Table of contents" });
  await expect(view).toHaveCount(1);
  const longTitle = view.locator(".contents-title");
  await expect(longTitle).toHaveText(
    "Die Reise durch die leisen Straßen der alten Hafenstadt",
  );
  expect(
    await longTitle.evaluate(
      (el) =>
        el.scrollWidth > el.clientWidth &&
        el.scrollHeight <= el.clientHeight &&
        getComputedStyle(el).textOverflow === "ellipsis",
    ),
  ).toBe(true);
  expect(await view.boundingBox()).toEqual({
    x: 0,
    y: 0,
    width: 320,
    height: 568,
  });
  await expect(
    view.getByRole("button", {
      name: /Paragraph help|Next page|Previous page/,
    }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();

  await page.getByLabel("Next page").tap();
  await expect(page.locator("footer")).toHaveText(/^2 /);
  await page.getByLabel("Previous page").tap();
  await expect(page.locator("footer")).toHaveText(/^1 /);
  await expect(page.locator("article")).toBeFocused();
  await page.locator("#running-title").tap();
  await expect(page.locator(":popover-open,dialog[open]")).toHaveCount(0);
  await page.getByRole("button", { name: "Paragraph help" }).press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Reading companion" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Escape");
  await open.tap();
  await page.locator(".chapters button").first().tap();
  await expect(chapter).toHaveText(
    "Unter dem Sternenhimmel am Ende der langen Reise",
  );
  await expect(page.locator(".reader-head span")).toHaveText(
    "Die Reise durch die leisen Straßen der alten Hafenstadt",
  );
  for (const line of [chapter, page.locator(".reader-head span")]) {
    expect(
      await line.evaluate(
        (el) =>
          el.scrollWidth > el.clientWidth &&
          getComputedStyle(el).textOverflow === "ellipsis",
      ),
    ).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test("declared chapters start columns, nested and inferred headings stay inline", async ({
  page,
}) => {
  await load(page, "breaks");
  const open = page.getByRole("button", { name: "Table of contents" });
  const count = page.locator("footer small");
  const heading = page.locator("article h2");
  await expect(count).toHaveText("1 / 3");
  await expect(heading.nth(1)).toBeInViewport();
  await expect(heading.nth(2)).not.toBeInViewport();
  await open.tap();
  await page.getByRole("button", { name: "Innenhof" }).tap();
  await expect(count).toHaveText("1 / 3");
  await expect(page.locator(".reader-head small")).toHaveText("Innenhof");
  await page.keyboard.press("ArrowRight");
  async function checkStart() {
    await expect(count).toHaveText("2 / 3");
    await expect(heading.nth(2)).toBeInViewport();
    await expect(heading.nth(3)).toBeInViewport();
    await expect(page.locator(".reader-head small")).toHaveText("Zwei");
    expect(
      Math.abs(
        (await heading.nth(2).boundingBox())!.y -
          (await page.locator(".frame").boundingBox())!.y,
      ),
    ).toBeLessThan(1);
  }
  await checkStart();
  await open.tap();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Close" }).tap();
  await expect(open).toBeFocused();
  await checkStart();
  await page.setViewportSize({ width: 373, height: 650 });
  await checkStart();
  await page.getByLabel("Lesy library").tap();
  await page.reload();
  await page.getByText("Die Reise").tap();
  await checkStart();
  await open.tap();
  await page.getByRole("button", { name: "Drei" }).tap();
  await expect(count).toHaveText("3 / 3");
  await open.tap();
  await page.getByRole("button", { name: "Zwei" }).tap();
  await checkStart();
});

test("25 chapters scroll without shrinking the title or moving the header", async ({
  page,
}) => {
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  const file = await chapterFixture("markers", "A", 25);
  await (
    await chooser
  ).setFiles({
    name: "paths.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from(await file.arrayBuffer()),
  });
  const open = page.getByRole("button", { name: "Table of contents" });
  await open.tap();
  const dialog = page.getByRole("dialog", { name: "Table of contents" });
  const title = dialog.locator(".contents-title");
  const chapters = dialog.getByRole("navigation");
  const close = dialog.getByRole("button", { name: "Close" });
  await expect(chapters.getByRole("button")).toHaveCount(25);
  await expect(title).toHaveText("Fernwege");
  async function checkTitle() {
    const geometry = await title.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const text = range.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      const container = el.closest("dialog")!;
      const heading = container
        .querySelector("header")!
        .getBoundingClientRect();
      const source = container.querySelector("small")!.getBoundingClientRect();
      return {
        top: box.top,
        bottom: box.bottom,
        inkTop: text.top,
        inkBottom: text.bottom,
        headingBottom: heading.bottom,
        sourceTop: source.top,
        scroll: container.scrollTop,
      };
    });
    expect(geometry.inkTop).toBeGreaterThanOrEqual(geometry.top - 1);
    expect(geometry.inkBottom).toBeLessThanOrEqual(geometry.bottom + 1);
    expect(geometry.top).toBeGreaterThanOrEqual(geometry.headingBottom);
    expect(geometry.bottom).toBeLessThanOrEqual(geometry.sourceTop);
    expect(geometry.scroll).toBe(0);
    return geometry.top;
  }
  await checkTitle();
  await page.setViewportSize({ width: 320, height: 480 });
  await page.addStyleTag({
    content: `html { font-size: 26px }
      .contents-page h1 { font-size: 42px }
      .toc-source, .chapters button { font-size: 22px }`,
  });
  const top = await checkTitle();
  const late = chapters.getByRole("button", { name: "Ort 24", exact: true });
  await late.scrollIntoViewIfNeeded();
  expect(await chapters.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await checkTitle()).toBe(top);
  await late.tap();
  await expect(page.locator("article")).toBeFocused();
  const position = await page.locator("footer small").innerText();
  await page.setViewportSize({ width: 568, height: 320 });
  await open.press("Enter");
  await expect(close).toBeFocused();
  expect(
    await close.evaluate((el) => getComputedStyle(el).outlineStyle),
  ).not.toBe("none");
  await expect(late).toHaveAttribute("aria-current", "location");
  await expect(late).toBeInViewport({ ratio: 0.99 });
  await checkTitle();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await page.setViewportSize({ width: 320, height: 480 });
  await expect(page.locator("footer small")).toHaveText(position);
});

test("TURN-1 · blank lower page turns exactly once in either direction and respects gesture cancellation", async ({
  page,
}) => {
  await load(page, "breaks");
  const indicator = page.locator("footer small");
  const previous = page.getByRole("button", { name: "Previous page" });
  const next = page.getByRole("button", { name: "Next page" });
  const session = await page.context().newCDPSession(page);
  const surface = (await page.locator(".frame").boundingBox())!;
  const y = Math.floor(surface.y + surface.height * 0.85);
  const swipe = async (from: number, to: number, dy = 0, cancel = false) => {
    expect(
      await page.evaluate(
        ({ x, y }) => !document.elementFromPoint(x, y)?.closest("[data-index]"),
        { x: from, y },
      ),
    ).toBe(true);
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: from, y }],
    });
    // Give the gesture a real duration so Chromium doesn't interpret a
    // single-frame fling and the following tap as a request to stop scrolling.
    for (const fraction of [0.3, 0.7, 0.95, 1]) {
      await page.waitForTimeout(35);
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [
          { x: from + (to - from) * fraction, y: y + dy * fraction },
        ],
      });
    }
    await page.waitForTimeout(150);
    await session.send("Input.dispatchTouchEvent", {
      type: cancel ? "touchCancel" : "touchEnd",
      touchPoints: [],
    });
  };
  await expect(indicator).toHaveText("1 / 3");
  await page.keyboard.press("ArrowRight");
  await expect(indicator).toHaveText("2 / 3");
  await swipe(306, 76);
  await expect(indicator).toHaveText("3 / 3");
  await expect(
    page.locator("article").getByText("Hafen", { exact: true }),
  ).toBeInViewport();
  await expect(next).toBeDisabled();
  await swipe(76, 306);
  await expect(indicator).toHaveText("2 / 3");
  await expect(
    page.locator("article").getByText("Stadtlicht", { exact: true }),
  ).toBeInViewport();
  await swipe(76, 306);
  await expect(indicator).toHaveText("1 / 3");
  await expect(previous).toBeDisabled();
  await next.tap();
  await expect(indicator).toHaveText("2 / 3");
  await swipe(10, 270);
  await expect(indicator).toHaveText("2 / 3");
  await swipe(110, 165, -130);
  await expect(indicator).toHaveText("2 / 3");
  await swipe(310, 60, 0, true);
  await expect(indicator).toHaveText("2 / 3");
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x: 280, y, id: 1 },
      { x: 320, y, id: 2 },
    ],
  });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      { x: 90, y, id: 1 },
      { x: 130, y, id: 2 },
    ],
  });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(indicator).toHaveText("2 / 3");
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 180, y }],
  });
  await page.waitForTimeout(650);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await previous.tap();
  await expect(indicator).toHaveText("1 / 3");
});
