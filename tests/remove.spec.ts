import { test, expect, type Page } from "@playwright/test";
import { chapterFixture, navFixture } from "./navFixture";

async function pick(page: Page, file: Blob) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (
    await chooser
  ).setFiles({
    name: "local.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from(await file.arrayBuffer()),
  });
  await expect(page.locator("article")).toBeVisible();
}

// Read only the keys in this isolated browser context. Both stores must commit together.
async function keys(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ books: IDBValidKey[]; items: IDBValidKey[] }>(
        (resolve, reject) => {
          const req = indexedDB.open("lesy");
          req.onsuccess = () => {
            const tx = req.result.transaction(["items", "books"]);
            const items = tx.objectStore("items").getAllKeys();
            const books = tx.objectStore("books").getAllKeys();
            tx.oncomplete = () => {
              req.result.close();
              resolve({ items: items.result, books: books.result });
            };
            tx.onabort = () => reject(tx.error);
          };
          req.onerror = () => reject(req.error);
        },
      ),
  );
}

test("cancel, remove one import, then import the exact file from the start", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/");
  const home = page.getByLabel("Lesy library");
  const indicator = page.locator("footer small");
  const sample = page.getByText("Das letzte Licht", { exact: true });
  const remove = page.getByRole("button", { name: "Remove Fernwege" });
  const dialog = page.getByRole("dialog");
  const open = page.getByRole("button", { name: "Table of contents" });
  await sample.tap();
  await expect(page.locator("article")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await home.tap();
  await pick(page, await navFixture());
  await page.keyboard.press("ArrowRight");
  await home.tap();
  await expect(sample).toBeVisible();
  const original = await keys(page);
  const file = await chapterFixture("short-nav");
  await pick(page, file);
  await open.tap();
  await page.getByRole("button", { name: "Ort 14", exact: true }).tap();
  await expect(page.getByText("Station14", { exact: true })).toBeInViewport();
  const saved = await indicator.innerText();
  await home.tap();
  await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(2);
  const all = await keys(page);
  await remove.tap();
  await expect(dialog).toHaveAccessibleName("Remove “Fernwege”?");
  await expect(dialog).toContainText("original EPUB stays in Files");
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await cancel.tap();
  await expect(remove).toBeFocused();
  expect(await keys(page)).toEqual(all);
  await page.getByText("Fernwege", { exact: true }).tap();
  await expect(indicator).toHaveText(saved);
  await home.tap();
  const otherTab = await context.newPage();
  await otherTab.goto("/");
  await otherTab.getByText("Fernwege", { exact: true }).tap();
  await expect(otherTab.locator("footer small")).toHaveText(saved);
  await remove.tap();
  await dialog.getByRole("button", { name: "Remove book" }).tap();
  await expect(remove).toHaveCount(0);
  expect(await keys(page)).toEqual(original);
  await otherTab.keyboard.press("ArrowLeft");
  await expect(otherTab.locator("footer small")).not.toHaveText(saved);
  await otherTab.close();
  await page.reload();
  await expect(sample).toBeVisible();
  expect(await keys(page)).toEqual(original);
  await expect(page.getByText("Fernwege", { exact: true })).toHaveCount(0);
  for (const title of ["Die Reise", "Das letzte Licht"]) {
    await page.getByText(title, { exact: true }).tap();
    await expect(indicator).toHaveText(/^2 \/ /);
    await home.tap();
  }
  await pick(page, file);
  await expect(indicator).toHaveText(/^1 \/ /);
  await expect(page.getByText("Station1", { exact: true })).toBeInViewport();
  const fresh = await keys(page);
  expect(fresh.books).toHaveLength(2);
  expect(fresh.books.some((key) => !all.books.includes(key))).toBe(true);
  await open.tap();
  await expect(page.locator(".toc-source")).toHaveText(
    "From EPUB · 15 entries",
  );
  await page.getByRole("button", { name: "Ort 15", exact: true }).tap();
  await expect(page.getByText("Station15", { exact: true })).toBeInViewport();
});

test("aborted deletion rolls back both stores, warns the reader and permits retry", async ({
  page,
}) => {
  await page.goto("/");
  await pick(page, await navFixture());
  await page.keyboard.press("ArrowRight");
  await page.getByLabel("Lesy library").tap();
  const remove = page.getByRole("button", { name: "Remove Die Reise" });
  await remove.tap();
  const before = await keys(page);
  // Simulate a storage failure after the second delete request succeeds but before commit.
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function (key) {
      const request = original.call(this, key);
      if (this.name === "books") {
        IDBObjectStore.prototype.delete = original;
        request.addEventListener("success", () => this.transaction.abort());
      }
      return request;
    };
  });
  const confirm = page.getByRole("button", { name: "Remove book" });
  await confirm.tap();
  await expect(page.getByRole("alert")).toContainText("Couldn’t remove");
  expect(await keys(page)).toEqual(before);
  await page.getByText("Cancel", { exact: true }).tap();
  await page.reload();
  await page.getByText("Die Reise", { exact: true }).tap();
  await expect(page.locator("footer small")).toHaveText(/^2 \/ /);
  await page.getByLabel("Lesy library").tap();
  await remove.tap();
  await confirm.tap();
  await expect(remove).toHaveCount(0);
  expect(await keys(page)).toEqual({ books: [], items: [] });
  await expect(page.getByText("Das letzte Licht")).toBeVisible();
});
