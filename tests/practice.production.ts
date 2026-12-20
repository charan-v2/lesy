import { test, expect } from "@playwright/test";
test("HELP-6 HELP-7 · production has no practice action or external help", async ({
  page,
}) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/")) calls.push(r.url());
  });
  await page.goto("/");
  await expect(page.getByText("Try AI examples")).toHaveCount(0);
  await expect(page.getByText("German sample", { exact: true })).toBeVisible();
  await expect(page.getByText("Try practice EPUB")).toHaveCount(0);
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (await picker).setFiles("public/sample.epub");
  const verb = page.locator("article").getByText("stieg", { exact: true });
  await verb.tap();
  await verb.tap();
  await expect(page.getByRole("dialog")).toContainText(
    "Live help isn’t enabled here",
  );
  expect(calls).toEqual([]);
});
