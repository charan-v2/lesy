import { test, expect } from "@playwright/test";
import { importBook } from "./helpFixture";

test("HELP-1 HELP-6 · no canned sample answers or automatic submissions", async ({
  page,
  request,
}) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/help")
      calls.push(r.url());
  });
  await page.goto("/");
  await page.getByText("Das letzte Licht", { exact: true }).tap();
  const verb = page.locator("article").getByText("stieg", { exact: true });
  await verb.tap();
  await verb.tap();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("German dictionary")).toBeVisible();
  await expect(dialog.getByRole("link", { name: "CC BY-SA 4.0" })).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Optional contextual AI" }),
  ).toBeVisible();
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
