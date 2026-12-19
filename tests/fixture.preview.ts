import { test, expect } from "@playwright/test";
test("preview offers local fixtures only and never requests help", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (await picker).setFiles("public/sample.epub");
  const dialog = page.getByRole("dialog");
  const verb = page.locator("article").getByText("stieg", { exact: true });
  await verb.tap();
  await verb.tap();
  await expect(dialog).toContainText("Prepared example, no AI");
  await expect(dialog.locator("h3")).toHaveText("einsteigen");
  await dialog.getByLabel("Close").tap();
  const box = (await verb.boundingBox())!;
  await page.mouse.move(box.x + 4, box.y + 5);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await dialog.getByText("Translation").tap();
  await expect(dialog).toContainText("He got on the train.");
  await dialog.getByLabel("Close").tap();
  const light = page.getByText("Licht", { exact: true }).first();
  await light.tap();
  await light.tap();
  await expect(dialog).toContainText("Live help isn’t enabled on this preview");
  await expect(dialog.locator("h3")).toHaveCount(0);
  await expect(dialog.getByRole("tab")).toHaveCount(0);
  await dialog.getByLabel("Close").tap();
  const point = (await light.boundingBox())!;
  await page.mouse.move(point.x + 3, point.y + 4);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  const tabs = dialog.getByRole("tab");
  await expect(tabs).toHaveText(["Vocabulary", "Hints", "Translation"]);
  await tabs.first().press("ArrowRight");
  await expect(tabs.nth(1)).toBeFocused();
  await expect(dialog.getByRole("tabpanel", { name: "Hints" })).toContainText(
    "unavailable",
  );
  await tabs.last().tap();
  await expect(
    dialog.getByRole("tabpanel", { name: "Translation" }),
  ).toContainText("Live help isn’t enabled");
  await expect(dialog).not.toContainText("Ein Licht");
  expect(requests).toEqual([]);
});
