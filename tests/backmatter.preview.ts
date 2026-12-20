import { test, expect } from "@playwright/test";
import { convertedFixture } from "./convertedFixture";

for (const rich of [false, true])
  for (const kind of ["intact", "separate", "shared", "semantic"] as const) {
    test(`back matter / ${kind} / ${rich ? "Foliate" : "text"}`, async ({
      page,
    }) => {
      await page.goto("/");
      if (rich) await page.getByRole("checkbox", { name: /Foliate/ }).check();
      const picker = page.waitForEvent("filechooser");
      await page.getByRole("button", { name: "Import EPUB" }).tap();
      await (
        await picker
      ).setFiles({
        name: "harbour.epub",
        mimeType: "application/epub+zip",
        buffer: await convertedFixture(kind),
      });
      if (rich) await expect.poll(() => page.frames().length).toBe(2);
      const view = rich ? page.frames()[1] : page.mainFrame();
      await expect(view.locator("article")).toBeVisible();
      await page.getByRole("button", { name: "Table of contents" }).tap();
      await page.locator(".chapters button").last().tap();
      const frame = (await page.locator(".frame").boundingBox())!;
      const end = view.getByText("Abendrot", { exact: true });
      const title = view
        .locator("article p")
        .filter({ hasText: /^Wegweiser$/ });
      await expect
        .poll(async () => Math.abs((await end.boundingBox())!.x - frame.x))
        .toBeLessThan(1);
      expect((await title.boundingBox())!.x).toBeGreaterThanOrEqual(
        frame.x + frame.width - 1,
      );
      await page.getByLabel("Next page").tap();
      await expect
        .poll(async () => {
          const rect = (await title.boundingBox())!;
          return Math.max(
            Math.abs(rect.x - frame.x),
            Math.abs(rect.y - frame.y),
          );
        })
        .toBeLessThan(1);
      expect((await end.boundingBox())!.x).toBeLessThan(frame.x - 1);
      const first = view.locator(".printed-link").first();
      await expect(first).toHaveJSProperty("inert", false);
      await page.getByLabel("Lesy library").tap();
      await page.reload();
      await page.getByText("Hafenlicht").tap();
      if (rich) await expect.poll(() => page.frames().length).toBe(2);
      const reopened = rich ? page.frames()[1] : page.mainFrame();
      await expect(reopened.locator(".printed-link").first()).toHaveJSProperty(
        "inert",
        false,
      );
      await reopened.locator(".printed-link").first().tap();
      await expect(page.locator("#running-chapter")).toContainText("Silber");
    });
  }
