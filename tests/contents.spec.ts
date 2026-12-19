import { writeFile, utimes } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import { navFixture, chapterFixture } from "./navFixture";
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

for (const variant of ["identical", "new timestamp", "renamed copy"]) {
  test(
    "refresh legacy contents with " + variant + " and retain the late position",
    async ({ page }, testInfo) => {
      const file = await chapterFixture("short-nav");
      const original = Date.UTC(2024, 0, 1);
      async function pick(blob: Blob, repeat = false) {
        const name =
          repeat && variant === "renamed copy" ? "walk (1).epub" : "walk.epub";
        const modified =
          repeat && variant !== "identical" ? original + 86400000 : original;
        const path = testInfo.outputPath(name);
        await writeFile(path, Buffer.from(await blob.arrayBuffer()));
        await utimes(path, modified / 1000, modified / 1000);
        const picker = page.waitForEvent("filechooser");
        await page.getByRole("button", { name: "Import EPUB" }).tap();
        const chooser = await picker;
        await chooser.element().evaluate((el) => {
          el.addEventListener(
            "change",
            () => {
              const selected = (el as HTMLInputElement).files![0];
              document.body.dataset.picked = JSON.stringify([
                selected.name,
                selected.lastModified,
              ]);
            },
            { once: true, capture: true },
          );
        });
        await chooser.setFiles(path);
        await expect(page.locator("body")).toHaveAttribute(
          "data-picked",
          JSON.stringify([name, modified]),
        );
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
      await expect(page.locator(".toc-source")).toHaveText(
        "From EPUB · 2 entries",
      );
      await expect(page.getByText("Index details")).toHaveCount(0);
      await page.getByLabel("Close").tap();
      await home.tap();
      await pick(file, true);
      await expect(page.getByRole("status")).toContainText("Index updated.");
      await expect(page.locator(".toc-source")).toHaveText(
        "From EPUB · 15 entries",
      );
      await expect(chapter(14)).toHaveAttribute("aria-current", "location");
      await page.getByLabel("Close").tap();
      await expect(page.locator("article")).toBeFocused();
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
      await page.getByLabel("Close").tap();
      await home.tap();
      await pick(await chapterFixture("short-nav", "B"));
      await expect(page.locator("footer small")).toHaveText(/^1 /);
      await home.tap();
      await expect(page.getByText("Fernwege")).toHaveCount(2);
    },
  );
}

test("a fresh scan distinguishes unchanged results from retaining a longer index", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.method()));
  const short = await chapterFixture("two");
  async function pick(file: Blob) {
    const picker = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Import EPUB" }).tap();
    await (
      await picker
    ).setFiles({
      name: "walk.epub",
      mimeType: "application/epub+zip",
      buffer: Buffer.from(await file.arrayBuffer()),
    });
    await expect(page.locator("article")).toBeVisible();
  }
  const home = page.getByLabel("Lesy library");
  const close = page.getByLabel("Close");
  await pick(short);
  await expect(page.getByRole("dialog")).toBeHidden();
  await home.tap();
  await pick(short);
  await expect(page.getByRole("status")).toContainText(
    "No additional entries found",
  );
  await expect(page.locator(".toc-source")).toHaveText("From EPUB · 2 entries");
  await page.getByText("Index details").tap();
  await expect(page.locator(".refresh details")).toHaveText(
    "Index detailsNAV · 2 of 4 links matched · 1 missing anchor · 1 invalid or externalNCX · Unavailable or unreadable",
  );
  await close.tap();
  await home.tap();
  await pick(await chapterFixture("short-nav"));
  await expect(page.getByRole("status")).toContainText("Index updated.");
  await close.tap();
  await home.tap();
  await pick(short);
  await expect(page.getByRole("status")).toContainText(
    "Kept the longer saved index.",
  );
  await expect(page.locator(".toc-source")).toHaveText(
    "From EPUB · 15 entries",
  );
  await close.tap();
  await page.getByRole("button", { name: "Table of contents" }).tap();
  await expect(page.getByText("Index details")).toHaveCount(0);
  expect(requests).toEqual([]);
});
