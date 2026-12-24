import { expect, test, type Page } from "@playwright/test";

const labels = [
  "Die Wichtelmänner · Drittes Märchen",
  "Der Fuchs und die Gänse",
  "Quellen und Lizenz",
];
async function checkStart(page: Page, index: number) {
  const heading = page.locator("article h2").nth(index + 1);
  await expect(heading).toHaveText(labels[index]);
  await expect(heading).toBeInViewport({ ratio: 0.99 });
  const frame = (await page.locator(".frame").boundingBox())!;
  const box = (await heading.boundingBox())!;
  expect(Math.abs(box.y - frame.y)).toBeLessThan(1);
  await expect(page.locator(".reader-head small")).toHaveText(labels[index]);
}
for (const source of ["Library", "Files"]) {
  test("BOOK-1 BOOK-2 · Grimm via " + source, async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (r) => {
      const url = new URL(r.url());
      // The only API traffic permitted on startup is the same-origin, empty configuration GET.
      if (
        r.method() === "GET" &&
        r.url() === "http://127.0.0.1:5173/api/help" &&
        !r.postData()
      )
        return;
      if (
        r.method() === "POST" &&
        r.url() === "http://127.0.0.1:5173/api/dictionary"
      )
        return;
      if (
        url.hostname !== "127.0.0.1" ||
        url.pathname.startsWith("/api/") ||
        r.method() !== "GET"
      )
        requests.push(url.pathname);
    });
    await page.goto("/");
    const builtin = page.getByRole("button", {
      name: /Brüder Grimm.*Zwei Märchen/,
    });
    if (source === "Files") {
      const chooser = page.waitForEvent("filechooser");
      await page.getByRole("button", { name: "Import EPUB" }).tap();
      await (await chooser).setFiles("public/grimm.epub");
    } else {
      await expect(builtin).toBeVisible({ timeout: 2000 });
      await builtin.tap();
    }
    const links = page.locator("article .printed-link");
    await expect(links).toHaveText(labels);
    const count = page.locator("footer small");
    await expect(count).toHaveText(/^1 \/ \d+$/);
    expect(
      Number((await count.textContent())!.split("/")[1]),
    ).toBeGreaterThanOrEqual(5);
    const frame = (await page.locator(".frame").boundingBox())!;
    const y = Math.floor(frame.y + frame.height * 0.86);
    const session = await page.context().newCDPSession(page);
    const swipe = async (xs: number[]) => {
      expect(
        await page.evaluate(
          ({ x, y }) =>
            document.elementFromPoint(x, y)?.closest("[data-index]") === null,
          { x: xs[0], y },
        ),
      ).toBe(true);
      for (const [i, x] of xs.entries()) {
        await session.send("Input.dispatchTouchEvent", {
          type: i ? "touchMove" : "touchStart",
          touchPoints: [{ x, y }],
        });
        await page.waitForTimeout(45);
      }
      await session.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    };
    await swipe([302, 265, 192, 105, 78]);
    await expect(count).toHaveText(/^2 \//);
    await checkStart(page, 0);
    await page.getByLabel("Previous page").tap();
    await links.nth(1).tap();
    await checkStart(page, 1);
    const menu = page.getByLabel("Table of contents");
    await menu.tap();
    await expect(page.locator(".toc-source")).toHaveText(
      "From EPUB · 3 entries",
    );
    const chapters = page.locator(".chapters button");
    await expect(chapters.nth(1)).toHaveAttribute("aria-current", "location");
    await chapters.nth(2).tap();
    await checkStart(page, 2);
    await expect(page.locator("article")).toContainText("Wikisource");
    await expect(page.locator("article")).toContainText("2.0 Deutschland");
    await expect(page.locator("article a[href^=http]")).toHaveCount(0);
    await menu.tap();
    await chapters.nth(0).tap();
    await checkStart(page, 0);
    const word = page.locator("article p").getByText("Wiege", { exact: true });
    await word.tap();
    await word.tap();
    await expect(
      page.getByRole("dialog").getByLabel("German dictionary"),
    ).toBeVisible();
    await expect(
      page.getByRole("dialog").getByRole("link", { name: "CC BY-SA 4.0" }),
    ).toHaveCount(0);
    await page.getByLabel("Close").tap();
    await page.getByLabel("Next page").tap();
    const saved = await count.textContent();
    await page.getByLabel("Lesy library").tap();
    await page.reload();
    await expect(
      page.getByText("Das letzte Licht", { exact: true }),
    ).toBeVisible();
    await expect(page.locator(".remove-import")).toHaveCount(0);
    await expect(page.getByText("Zwei Märchen", { exact: true })).toHaveCount(
      1,
    );
    await builtin.tap();
    await expect(count).toHaveText(saved!);
    await expect(page.locator(".reader-head small")).toHaveText(labels[0]);
    await page.setViewportSize({ width: 320, height: 568 });
    await menu.tap();
    await chapters.nth(1).tap();
    await checkStart(page, 1);
    expect(requests).toEqual([]);
  });
}
