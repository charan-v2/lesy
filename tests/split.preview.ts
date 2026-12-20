import { test, expect, type Page } from "@playwright/test";
import { splitFixture } from "./splitFixture";
async function pick(page: Page, buffer: Buffer) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (
    await chooser
  ).setFiles({ name: "inseln.epub", mimeType: "application/epub+zip", buffer });
}
test("split NCX and printed targets resolve by evidence, never numeric order", async ({
  page,
}) => {
  await page.goto("/");
  await pick(page, await splitFixture());
  await page.getByLabel("Table of contents").tap();
  await expect(page.locator(".chapters button")).toHaveCount(14, {
    timeout: 1000,
  });
  await page.locator(".chapters").getByText("Kapitel 1", { exact: true }).tap();
  await expect(page.getByText("Insel1", { exact: true })).toBeInViewport();
  await expect(page.locator(".printed-link")).toHaveCount(14);
});
test("ambiguous duplicate headings remain unresolved", async ({ page }) => {
  await page.goto("/");
  await pick(page, await splitFixture(true));
  await page.getByLabel("Table of contents").tap();
  await expect(page.locator(".chapters button")).toHaveCount(13, {
    timeout: 1000,
  });
  await expect(
    page.locator(".chapters").getByText("Kapitel 1", { exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".printed-link")).toHaveCount(13);
});
