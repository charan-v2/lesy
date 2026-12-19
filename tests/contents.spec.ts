import { test, expect, type Page } from "@playwright/test";
import { navFixture } from "./navFixture";
async function load(page: Page, kind: "ncx" | "nav" | "missing" = "nav") {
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
  await expect(page.getByText("Anfang", { exact: true })).toBeInViewport();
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
      await expect(page.locator("article")).toBeFocused();
      await page.getByLabel("Lesy library").tap();
      await page.reload();
      await page.getByText("Die Reise").tap();
      await expect(fragment).toBeInViewport();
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
  await page.getByLabel("Next page").tap();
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
  await page.getByLabel("Close").tap();
  await expect(page.locator("footer small")).toHaveText(/^2 /);
});
