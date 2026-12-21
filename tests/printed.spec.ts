import { expect, test, type Page } from "@playwright/test";
import { printedFixture } from "./printedFixture";
async function pick(page: Page, buffer: Buffer) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (
    await chooser
  ).setFiles({
    name: "flusswege.epub",
    mimeType: "application/epub+zip",
    buffer,
  });
  await expect(page.locator("article")).toBeVisible();
}
for (const kind of ["same", "separate", "guide", "landmark", "nav"] as const) {
  test(
    "printed contents start on a fresh page and resolve exact links / " + kind,
    async ({ page }) => {
      await page.goto("/");
      await pick(page, await printedFixture(kind));
      const body = page.locator("article");
      const heading = body.locator("h2").first();
      await expect(heading).not.toBeInViewport();
      await expect(body.locator(".printed-link")).toHaveCount(4);
      await page.getByLabel("Next page").tap();
      await expect(heading).toBeInViewport();
      expect(
        Math.abs(
          (await heading.boundingBox())!.y -
            (await page.locator(".frame").boundingBox())!.y,
        ),
      ).toBeLessThan(1);
      await expect(
        body.getByRole("link", { name: /Fährhaus|Fehlt/ }),
      ).toHaveCount(0);
      if (kind === "same") {
        const box = (await body
          .getByRole("link", { name: "Deich" })
          .boundingBox())!;
        await page.mouse.move(box.x + 5, box.y + 5);
        await page.mouse.down();
        await page.mouse.move(box.x + 110, box.y + 5, { steps: 5 });
        await page.mouse.up();
        await expect(page.locator("footer small")).toHaveText(/^1 /);
        await page.getByLabel("Next page").tap();
      }
      await body.getByRole("link", { name: "Vorspiel" }).press("Enter");
      await expect(page.locator("footer small")).toHaveText(/^1 /);
      await expect(body).toBeFocused();
      await page.getByLabel("Next page").tap();
      await body.getByRole("link", { name: "Zur Fähre" }).tap();
      await expect(body.locator("h2").nth(1)).toBeInViewport();
      await page.getByLabel("Previous page").tap();
      await body.getByRole("link", { name: "Am Steg" }).tap();
      await expect(
        body.getByText("Sommerregen", { exact: true }),
      ).toBeInViewport();
      await expect(page.locator(".reader-head small")).toHaveText(
        "Sommerregen",
      );
      await page.getByLabel("Lesy library").tap();
      await page.reload();
      await page.getByText("Flusswege").tap();
      await expect(
        body.getByText("Sommerregen", { exact: true }),
      ).toBeInViewport();
    },
  );
}

test("old local prose recovers only unique complete labels, preserving progress", async ({
  page,
}) => {
  await page.goto("/");
  const file = await printedFixture("plain");
  await pick(page, file);
  await page.getByLabel("Next page").tap();
  await page.getByLabel("Lesy library").tap();
  await expect(page.getByText("Flusswege")).toBeVisible();
  // Simulate the pre-change record in this isolated test browser.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("lesy");
        req.onsuccess = () => {
          const tx = req.result.transaction("books", "readwrite");
          const cursor = tx.objectStore("books").openCursor();
          cursor.onsuccess = () => {
            const entry = cursor.result!;
            const saved = entry.value;
            delete saved.printed;
            entry.update(saved);
          };
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
  );
  await page.reload();
  await page.getByText("Flusswege").tap();
  await expect(page.locator("footer small")).toHaveText(/^2 /);
  const body = page.locator("article");
  await expect(body.getByRole("link")).toHaveCount(2);
  await expect(body.getByRole("link", { name: "Echo" })).toHaveCount(0);
  await body.getByRole("link", { name: "Deich" }).tap();
  await expect(body.locator("h2").last()).toBeInViewport();
  const pos = await page.locator("footer small").innerText();
  await page.getByLabel("Lesy library").tap();
  await pick(page, file);
  await expect(page.locator("footer small")).toHaveText(pos);
  await page.getByLabel("Table of contents").tap();
  await page
    .locator(".chapters")
    .getByRole("button", { name: "Contents", exact: true })
    .tap();
  await expect(body.getByRole("link", { name: "Fährhaus" })).toBeInViewport();
  await page.getByLabel("Lesy library").tap();
  await expect(page.getByText("Flusswege")).toHaveCount(1);
});
