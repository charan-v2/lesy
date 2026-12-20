import { test, expect } from "@playwright/test";
import { importBook, select, price } from "./helpFixture";
test("HELP-1 HELP-2 HELP-3 HELP-6 · only explicit sends get word and tab results", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const requests: unknown[] = [];
  page.on("request", (r) => {
    if (!r.url().endsWith("/api/help")) {
      requests.push(r.url());
      return;
    }
    requests.push([
      r.method(),
      r.headers()["x-lesy-consent"],
      r.method() === "POST" ? r.postDataJSON() : null,
    ]);
  });
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (await picker).setFiles("public/sample.epub");
  const dialog = page.getByRole("dialog");
  const verb = page.locator("article").getByText("stieg", { exact: true });
  await verb.tap();
  await verb.tap();
  const send = dialog.getByRole("button", { name: "Send example to Lesy" });
  await expect(send).toBeVisible({ timeout: 1500 });
  await expect(dialog).toContainText("No AI");
  await expect(dialog).toContainText("paragraph");
  await expect(dialog.locator("h3")).toHaveCount(0);
  await dialog.getByLabel("Close").tap();
  await verb.tap();
  await verb.tap();
  await expect(send).toBeVisible();
  expect(requests).toEqual([]);
  await send.tap();
  await expect(dialog).toContainText("Preview demo · Prepared example, no AI");
  await expect(dialog.locator("h3")).toHaveText("einsteigen");
  await dialog.getByText("English").tap();
  await expect(dialog).toContainText("to board");
  const paragraph = "Er stieg in den Zug ein.";
  expect(requests).toEqual([
    ["POST", "send-selection", { paragraph, selection: { start: 3, end: 8 } }],
  ]);
  await dialog.getByLabel("Close").tap();
  const box = (await verb.boundingBox())!;
  await page.mouse.move(box.x + 4, box.y + 5);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await dialog.getByText("Translation").tap();
  await expect(send).toBeVisible();
  expect(requests).toHaveLength(1);
  await send.tap();
  await expect(
    dialog.getByRole("tabpanel", { name: "Translation" }),
  ).toContainText("He got on the train.");
  await dialog.getByText("Vocabulary").tap();
  await expect(dialog.locator("h3")).toHaveText(["einsteigen", "der Zug"]);
  await dialog.getByText("Hints").tap();
  await expect(dialog).toContainText("Schau auf das letzte Wort.");
  await dialog.getByText("Another hint").tap();
  await expect(dialog).toContainText("trennbares Verb");
  await expect(dialog).not.toContainText("He got on the train.");
  await dialog.getByLabel("Close").tap();
  await verb.tap();
  await verb.tap();
  await expect(dialog.locator("h3")).toHaveText("einsteigen");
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
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual([
    "POST",
    "send-selection",
    { paragraph, selection: null },
  ]);
});

test("HELP-2 · two occurrences of Bank send distinct offsets and show different meanings", async ({
  page,
}) => {
  await importBook(page);
  const requests: unknown[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/help")) requests.push(r.postDataJSON());
  });
  const words = page.locator("article").getByText("Bank", { exact: true });
  const sheet = page.getByRole("dialog");
  for (const i of [1, 0]) {
    await words.nth(i).tap();
    await words.nth(i).tap();
    await expect(words.nth(i)).toHaveClass(/selected/);
    await sheet.getByRole("button", { name: "Send example to Lesy" }).tap();
    await expect(sheet).toContainText(i ? "Geldgeschäfte" : "langer Sitz");
    await sheet.getByText("English").tap();
    await expect(sheet.locator("details")).toContainText(i ? "bank" : "bench");
    await sheet.getByLabel("Close").tap();
  }
  expect(requests).toEqual(
    [23, 4].map((start) => ({
      paragraph: "Die Bank stand vor der Bank.",
      selection: { start, end: start + 4 },
    })),
  );
});

test("HELP-4 · close, reuse a pending word and ignore completion over a newer selection", async ({
  page,
}) => {
  await importBook(page);
  const sheet = page.getByRole("dialog");
  const send = sheet.getByRole("button", { name: "Send example to Lesy" });
  const close = sheet.getByLabel("Close");
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let posts = 0;
  await page.route("**/api/help", async (route) => {
    posts++;
    const response = await route.fetch();
    if (posts === 1) await gate;
    await route.fulfill({ response });
  });
  await select(page, 0, "stieg");
  await send.tap();
  await expect(sheet.getByRole("status")).toContainText("Getting help");
  await close.tap();
  await select(page, 0, "stieg");
  await expect(sheet.getByRole("status")).toContainText("Getting help");
  await close.tap();
  await select(page, 1, "stieg");
  await send.focus();
  const response = page.waitForResponse("**/api/help");
  release();
  await response;
  await expect(send).toBeFocused();
  await expect(sheet.locator("h3")).toHaveCount(0);
  await send.tap();
  await expect(sheet.locator("h3")).toHaveText("steigen");
  await close.tap();
  await select(page, 0, "ein");
  await expect(sheet.locator("h3")).toHaveText("einsteigen");
  expect(posts).toBe(2);
});

test("HELP-5 · refuse malformed output, retry deliberately and handle denied access", async ({
  page,
}) => {
  await importBook(page);
  const sheet = page.getByRole("dialog");
  const send = sheet.getByRole("button", { name: "Send example to Lesy" });
  const requests: unknown[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/help")) requests.push(r.postDataJSON());
  });
  await page.route(
    "**/api/help",
    (route) =>
      route.fulfill({
        json: {
          terms: [
            {
              lemma: "wrong",
              german: "wrong",
              english: "wrong",
              parts: [{ id: 4, form: "ein" }],
            },
          ],
        },
      }),
    { times: 1 },
  );
  await select(page, 1, "stieg");
  await send.tap();
  await expect(sheet.getByRole("alert")).toBeVisible();
  await expect(sheet).not.toContainText("wrong");
  await expect(sheet).toContainText("No AI");
  await sheet.getByRole("button", { name: "Retry" }).tap();
  await expect(sheet.locator("h3")).toHaveText("steigen");
  expect(requests).toEqual(
    Array(2).fill({ paragraph: price, selection: { start: 10, end: 15 } }),
  );
  await sheet.getByLabel("Close").tap();
  await page.route("**/api/help", (route) => route.fulfill({ status: 403 }), {
    times: 1,
  });
  await page.getByRole("button", { name: "Reading controls" }).tap();
  await page.getByRole("button", { name: "Paragraph help" }).tap();
  await send.tap();
  for (const tab of ["Vocabulary", "Hints", "Translation"]) {
    await sheet.getByRole("tab", { name: tab }).tap();
    await expect(sheet.getByRole("tabpanel", { name: tab })).toContainText(
      "demo is unavailable",
    );
  }
  await expect(send).toHaveCount(0);
  await expect(sheet.getByText("Retry")).toHaveCount(0);
  expect(requests).toHaveLength(3);
});

test("HELP-1 HELP-6 · sample notes stay local and the preview handler rejects missing consent and unknown prose", async ({
  page,
  request,
  baseURL,
}) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/help")) calls.push(r.method());
  });
  await page.goto("/");
  await page.getByRole("button", { name: /German sample/ }).tap();
  const verb = page.locator("article").getByText("stieg", { exact: true });
  await verb.tap();
  await verb.tap();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("h3")).toHaveText("einsteigen");
  await expect(dialog).toContainText("Word · Sample");
  expect(calls).toEqual([]);
  const headers = { origin: baseURL!, "x-lesy-mode": "preview" };
  const data = { paragraph: price, selection: null };
  const denied = await request.post("/api/help", { headers, data });
  expect(denied.status()).toBe(403);
  expect(await denied.text()).toBe("");
  const other = await request.post("/api/help", {
    headers: { ...headers, "x-lesy-consent": "send-selection" },
    data: { ...data, paragraph: "Ein unbekannter Satz." },
  });
  expect(other.status()).toBe(422);
  expect(await other.text()).toBe("");
});
