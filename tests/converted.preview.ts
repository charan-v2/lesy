import { expect, test } from "@playwright/test";
import { convertedFixture } from "./convertedFixture";

for (const rich of [false, true]) {
  test(
    "multi-paragraph chapter openings / " + (rich ? "Foliate" : "text"),
    async ({ page }) => {
      await page.goto("/");
      if (rich) await page.getByRole("checkbox", { name: /Foliate/ }).check();
      async function pick(kind: "normal" | "stale") {
        const picker = page.waitForEvent("filechooser");
        await page.getByRole("button", { name: "Import EPUB" }).tap();
        await (
          await picker
        ).setFiles({
          name: "Harbour.epub",
          mimeType: "application/epub+zip",
          buffer: await convertedFixture(kind),
        });
        await expect(page.getByLabel("Table of contents")).toBeVisible();
      }
      if (rich) {
        await pick("stale");
        await page.getByLabel("Table of contents").tap();
        await expect(page.locator(".chapters button")).toHaveCount(2);
        await page.locator(".chapters button").last().tap();
        await expect(page.locator("#running-chapter")).toContainText("Gold");
        await page.getByLabel("Lesy library").tap();
        await page.reload();
        await expect(page.getByText("Hafenlicht")).toHaveCount(1);
        await page.getByRole("checkbox", { name: /Foliate/ }).check();
      }
      await pick("normal");
      if (rich) await expect.poll(() => page.frames().length).toBe(2);
      const view = rich ? page.frames()[1] : page.mainFrame();
      await expect(view.locator("article")).toBeVisible();
      const toc = page.getByRole("button", { name: "Table of contents" });
      if (rich)
        await expect(page.locator("#running-chapter")).toContainText("Gold");
      await toc.tap();
      const rows = page.locator(".chapters button");
      await expect(rows).toHaveCount(14, { timeout: 1500 });
      await expect(view.locator(".printed-link")).toHaveCount(14);
      for (const n of [1, 4, 12, 14]) {
        await rows.nth(n - 1).tap();
        await expect
          .poll(async () => {
            const marker = (await view
              .getByText("Boje" + n, { exact: true })
              .boundingBox())!;
            const frame = (await page.locator(".frame").boundingBox())!;
            const opening = (await view
              .locator("article p")
              .filter({ hasText: /^BEI DER$/ })
              .nth(n - 1)
              .boundingBox())!;
            return (
              Math.abs(marker.x - frame.x) < 1 &&
              marker.y >= frame.y &&
              marker.y < frame.y + frame.height &&
              Math.abs(opening.y - frame.y) < 1
            );
          })
          .toBe(true);
        if (n !== 14) await toc.tap();
      }
      const fourth = view.locator(".printed-link").nth(3);
      for (
        let i = 0;
        i < 3 && (await fourth.evaluate((a) => a.hasAttribute("inert")));
        i++
      ) {
        await page.getByLabel("Next page").tap();
        await page.waitForTimeout(155);
      }
      await expect(fourth).toHaveJSProperty("inert", false);
      await fourth.tap();
      await expect(page.locator("#running-chapter")).toContainText("Kupfer");
      await expect
        .poll(async () =>
          Math.abs(
            (await view.getByText("Boje4", { exact: true }).boundingBox())!.x -
              (await page.locator(".frame").boundingBox())!.x,
          ),
        )
        .toBeLessThan(1);
      await page.getByLabel("Lesy library").tap();
      await page.reload();
      await expect(page.getByText("Hafenlicht")).toHaveCount(1);
      await page.getByText("Hafenlicht").tap();
      await expect(page.locator("#running-chapter")).toContainText("Kupfer");
    },
  );
}
