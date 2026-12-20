import { expect, test } from "@playwright/test";
import { splitFixture } from "./splitFixture";

test("OPEN-6 · a saved experimental import reopens at the same word without a renderer choice or storage rewrite", async ({
  page,
}) => {
  await page.goto("/");
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (
    await picker
  ).setFiles({
    name: "islands.epub",
    mimeType: "application/epub+zip",
    buffer: await splitFixture(),
  });
  await page.getByLabel("Table of contents").tap();
  await page
    .locator(".chapters")
    .getByText("Kapitel 11", { exact: true })
    .tap();
  await expect(page.getByText("Insel11", { exact: true })).toBeInViewport();
  await page.getByLabel("Lesy library").tap();
  await expect(page.getByText("Inselwege")).toBeVisible();

  // The experiment stored presentation hints alongside the ordinary
  // passages, index and item.word. Model that optional field on disk.
  function snapshot(seed: boolean) {
    return page.evaluate(
      (seed) =>
        new Promise<{ id: string; word: number; legacy: boolean }>(
          (resolve, reject) => {
            const request = indexedDB.open("lesy");
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const db = request.result;
              const tx = db.transaction(
                ["items", "books"],
                seed ? "readwrite" : "readonly",
              );
              const items = tx.objectStore("items").getAll();
              const store = tx.objectStore("books");
              const cursor = store.openCursor();
              let legacy = false;
              cursor.onsuccess = () => {
                const row = cursor.result!;
                if (seed)
                  row.update({
                    ...row.value,
                    layout: { 0: { center: true, emphasis: [[3, 7]] } },
                  });
                legacy = seed || row.value.layout?.[0]?.center === true;
              };
              tx.oncomplete = () => {
                db.close();
                const [{ id, word }] = items.result;
                resolve({ id, word, legacy });
              };
              tx.onabort = () => reject(tx.error);
            };
          },
        ),
      seed,
    );
  }
  const saved = await snapshot(true);
  expect(saved.word).toBeGreaterThan(0);
  await page.reload();
  await expect(page.getByText("Inselwege")).toHaveCount(1);
  await expect(page.getByRole("checkbox", { name: /Foliate/ })).toHaveCount(0, {
    timeout: 1000,
  });
  await page.getByText("Inselwege").tap();
  await expect(page.getByText("Insel11", { exact: true })).toBeInViewport();
  await expect(page.locator("foliate-paginator,iframe")).toHaveCount(0);
  await page.getByRole("button", { name: "Reading controls" }).tap();
  await expect(
    page.getByRole("button", { name: "Paragraph help" }),
  ).toBeVisible();
  await expect(page.getByText(/Use text reader|Foliate/i)).toHaveCount(0);
  expect(await snapshot(false)).toEqual(saved);
  await page.keyboard.press("Escape");
  await page.getByLabel("Next page").tap();
  await expect(page.getByText("Insel12", { exact: true })).toBeInViewport();
  await page.getByLabel("Previous page").tap();
  await expect(page.getByText("Insel11", { exact: true })).toBeInViewport();
});
