import { test, expect } from "@playwright/test";
import { engineFixture } from "./engineFixture";
for (const kind of [
  "nav",
  "ncx",
  "legacy",
  "alias",
  "mixed",
  "large",
  "oversize",
  "resources",
] as const) {
  test("local preview engine / " + kind, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 395, height: 750 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.route("https://example.invalid/**", (route) => route.abort());
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.method()));
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Import EPUB" }).tap();
    await (
      await chooser
    ).setFiles({
      name: "fixture.epub",
      mimeType: "application/epub+zip",
      buffer: await engineFixture(kind),
    });
    const alert = page.getByRole("alert");
    if (kind === "oversize") {
      await expect(alert).toContainText("500,000 characters");
      expect(requests).toEqual([]);
      return;
    }
    const contents = page.getByRole("button", { name: "Table of contents" });
    await expect(contents.or(alert)).toBeVisible({ timeout: 30000 });
    await expect(alert).toHaveCount(0);
    await expect(page.locator("#running-title")).toHaveText("Wege im Regen");
    await expect(page.locator("article h2").first()).toHaveText("Grüne Wege");
    await expect(
      page.locator("article img,article style,article iframe,article script"),
    ).toHaveCount(0);
    await contents.tap();
    await expect(page.locator(".toc-source")).toHaveText(
      "From EPUB · 4 entries",
    );
    const rows = page.locator(".chapters button");
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(1)).toHaveAccessibleName("Brücke");
    await rows.nth(1).tap();
    await expect(page.locator("article p").nth(1)).toBeInViewport();
    await contents.tap();
    await rows.nth(2).tap();
    const target = page.locator("article h2").nth(1);
    await expect(target).toBeInViewport();
    const count = page.locator("footer small");
    const pos = await count.innerText();
    if (kind === "large") expect(parseInt(pos)).toBeGreaterThan(700);
    expect(
      Math.abs(
        (await page.locator(".frame").boundingBox())!.y -
          (await target.boundingBox())!.y,
      ),
    ).toBeLessThan(1);
    await page.keyboard.press("ArrowLeft");
    await expect(target).not.toBeInViewport();
    await page.keyboard.press("ArrowRight");
    await expect(count).toHaveText(pos);
    expect(requests).toEqual([]);
    await page.getByLabel("Lesy library").tap();
    await page.reload();
    await page.getByText("Wege im Regen").tap();
    await expect(count).toHaveText(pos, { timeout: 30000 });
    await expect(target).toBeInViewport();
    await page.setViewportSize({ width: 375, height: 667 });
    await expect(target).toBeInViewport();
    await contents.tap();
    await expect(rows.nth(2)).toHaveAttribute("aria-current", "location");
    await rows.last().tap();
    await expect(page.locator("article h2").last()).toBeInViewport();
  });
}
