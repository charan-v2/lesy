import { test, expect, type Page } from "@playwright/test";
import { navFixture } from "./navFixture";
import { openBook } from "../src/reader";
import { readFile } from "node:fs/promises";

const sample = "Das letzte Licht";
const story = "Zwei Märchen";
const samples = (page: Page) => page.getByRole("region", { name: "Samples" });
const imports = (page: Page) =>
  page.getByRole("region", { name: "Imported books" });
const home = (page: Page) => page.getByLabel("Lesy library").click();

for (const mobile of [true, false]) {
  test.describe(mobile ? "phone" : "desktop", () => {
    test.use({
      isMobile: mobile,
      hasTouch: mobile,
      viewport: mobile
        ? { width: 320, height: 568 }
        : { width: 1280, height: 850 },
    });
    test("LIB-1 LIB-3 · same shelf, accessible User credits and a single plus that opens Files", async ({
      page,
    }) => {
      await page.goto("/");
      const user = page.getByRole("button", { name: "User", exact: true });
      await expect(user).toBeVisible({ timeout: 1800 });
      await expect(user).toBeEnabled();
      await user.click();
      const dialog = page.getByRole("dialog", { name: "Reading account" });
      await dialog.getByText("Privacy & data", { exact: true }).click();
      await expect(dialog.getByRole("link", { name: "Wiktionary via Kaikki" })).toBeVisible();
      await expect(dialog.getByRole("link", { name: "CC BY-SA 4.0" })).toHaveAttribute("href", "https://creativecommons.org/licenses/by-sa/4.0/");
      await expect(dialog).toContainText("Only individual words");
      await expect(dialog).toContainText("adapted");
      await dialog.getByRole("button", { name: "Close" }).click();
      const sign = page.getByRole("button", { name: "Import EPUB" });
      await expect(
        imports(page).getByRole("button", { name: "Import EPUB" }),
      ).toBeInViewport();
      await expect(samples(page).locator(".volume strong")).toHaveText([
        sample,
        story,
      ]);
      await expect(imports(page).locator(".volume")).toHaveCount(0);
      await expect(
        page.getByText(
          /practice EPUB|Try AI|Continue reading|Start reading|sign in/i,
        ),
      ).toHaveCount(0);
      expect((await user.boundingBox())!.x).toBeGreaterThan(
        (await page.locator("header strong").boundingBox())!.x,
      );
      expect((await samples(page).boundingBox())!.y).toBeLessThan(
        (await imports(page).boundingBox())!.y,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(await page.evaluate(() => innerWidth));
      for (const row of await samples(page).locator(".volume").all()) {
        await expect(row).toContainText("0%");
        await expect(row.locator("svg[aria-hidden=true]")).toBeVisible();
      }
      const chooser = page.waitForEvent("filechooser");
      await sign.click();
      await (
        await chooser
      ).setFiles({
        name: "reise.epub",
        mimeType: "application/epub+zip",
        buffer: Buffer.from(await (await navFixture("breaks")).arrayBuffer()),
      });
      await expect(page.locator("footer small")).toHaveText("1 / 3");
      await page.getByLabel("Next page").click();
      await home(page);
      const row = imports(page).locator(".volume");
      await expect(row).toContainText("Die Reise");
      await expect(row).toContainText(/[1-9]\d?%/);
      const progress = await row.locator(".progress").innerText();
      await page.reload();
      await expect(row.locator(".progress")).toHaveText(progress);
      await row.press("Enter");
      await expect(page.locator("footer small")).toHaveText("2 / 3");
      await page.getByLabel("Next page").click();
      await home(page);
      await page.reload();
      await expect(row).toContainText("100%");
      await imports(page)
        .getByRole("button", { name: "Remove Die Reise" })
        .click();
      await page.getByRole("button", { name: "Remove book" }).click();
      await expect(row).toHaveCount(0);
      await expect(samples(page).locator(".volume")).toHaveCount(2);
    });
  });
}
test("HELP-1 · running title, chapter and printed heading taps leave reading alone", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByText(story).tap();
  await page.locator("article .printed-link").last().tap();
  const position = await page.locator("footer small").innerText();
  for (const heading of [
    page.locator("#running-title"),
    page.locator("#running-chapter"),
    page.locator("article h2").last(),
  ]) {
    await expect(heading).toBeInViewport();
    await heading.tap();
    await expect(
      page.locator(":popover-open,dialog[open],.selected"),
    ).toHaveCount(0, { timeout: 1000 });
    await expect(page.locator("footer small")).toHaveText(position);
  }
});

test("LIB-2 LIB-4 · exact accidental copy shares the newest place without hiding a different edition", async ({
  page,
}) => {
  await page.goto("/");
  const row = samples(page).locator(".volume").first();
  await row.tap();
  const words = page.locator("article [data-start]");
  await page.getByLabel("Next page").tap();
  await expect(page.locator("footer small")).toHaveText(/^2 /);
  const total = await words.count();
  const word = await words.evaluateAll((nodes) => {
    const start = document
      .querySelector(".frame")!
      .getBoundingClientRect().left;
    return nodes.findIndex(
      (node) => node.getBoundingClientRect().left >= start - 1,
    );
  });
  expect(word).toBeGreaterThan(0);
  await page.getByLabel("Previous page").tap();
  await home(page);
  await expect(row).toContainText("0%");
  const book = await openBook(
    new Blob([new Uint8Array(await readFile("public/sample.epub"))]),
  );
  await page.evaluate(
    ({ book, word }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("lesy");
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(["items", "books"], "readwrite");
          for (const id of ["accidental", "distinct"]) {
            const copy = structuredClone(book);
            if (id === "distinct") copy.passages[0].text = "Anderer Anfang";
            tx.objectStore("items").put({
              id,
              title: book.title,
              word: id === "distinct" ? 0 : word,
              opened: Date.now(),
            });
            tx.objectStore("books").put(copy, id);
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }),
    { book, word },
  );
  await page.reload();
  const percentage = Math.floor((100 * word) / total) + "%";
  await expect(row.locator(".progress")).toHaveText(percentage);
  const other = imports(page).locator(".volume");
  await expect(other).toHaveCount(1);
  await expect(other).toContainText(sample);
  await expect(imports(page).getByLabel("Remove " + sample)).toHaveCount(1);
  await row.tap();
  await expect(page.locator("footer small")).toHaveText(/^2 /);
  await expect(words.nth(word)).toBeInViewport();
  await home(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.reload();
  await expect(row.locator(".progress")).toHaveText(percentage);
  await row.tap();
  await expect(words.nth(word)).toBeInViewport();
  await home(page);
  await other.tap();
  await expect(
    page.locator("article").getByText("Anderer", { exact: true }),
  ).toBeInViewport();
  const keys = await page.evaluate(
    () =>
      new Promise<IDBValidKey[]>((resolve, reject) => {
        const req = indexedDB.open("lesy");
        req.onsuccess = () => {
          const db = req.result;
          const keys = db
            .transaction("books")
            .objectStore("books")
            .getAllKeys();
          keys.onsuccess = () => {
            db.close();
            resolve(keys.result);
          };
          keys.onerror = () => reject(keys.error);
        };
      }),
  );
  expect(keys).toEqual(["accidental", "distinct"]);
});
