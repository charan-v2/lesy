import { test, expect } from "@playwright/test";
import { importBook } from "./helpFixture";

test("HELP-1 HELP-6 · no canned sample answers or automatic submissions", async ({
  page,
  request,
}) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (
      r.method() !== "GET" ||
      (r.url().includes("/api/") && !r.url().endsWith("/api/help"))
    )
      calls.push(r.url());
  });
  await page.goto("/");
  await page.getByText("Das letzte Licht", { exact: true }).tap();
  const verb = page.locator("article").getByText("stieg", { exact: true });
  await verb.tap();
  await verb.tap();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Live help isn’t enabled here");
  await expect(dialog.locator("h3")).toHaveCount(0);
  await expect(dialog.getByRole("button")).toHaveCount(1);
  await dialog.getByLabel("Close").tap();
  await importBook(page);
  await page.getByRole("button", { name: "Paragraph help" }).focus();
  await page.getByRole("button", { name: "Paragraph help" }).tap();
  for (const name of ["Vocabulary", "Hints", "Translation"]) {
    await dialog.getByRole("tab", { name }).tap();
    await expect(dialog.getByRole("tabpanel", { name })).toContainText(
      "Live help isn’t enabled here",
    );
  }
  expect(calls).toEqual([]);
  for (const path of ["/api/help", "/api/pilot", "/api/friends"])
    expect((await request.post(path)).status()).toBe(404);
});
