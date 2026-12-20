import { test, expect, type Page } from "@playwright/test";
import { ZipWriter, Uint8ArrayWriter, TextReader } from "@zip.js/zip.js";

const train = "Er stieg in den Zug ein.";
const price = "Der Preis stieg um ein Prozent.";
async function importBook(page: Page) {
  const zip = new ZipWriter(new Uint8ArrayWriter());
  for (const [name, data] of Object.entries({
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<container><rootfile full-path="book.opf"/></container>',
    "book.opf":
      '<package><metadata><dc:title>Private title</dc:title></metadata><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>',
    "a.xhtml":
      "<html><body><p>" + train + "</p><p>" + price + "</p></body></html>",
  }))
    await zip.add(name, new TextReader(data));
  const buffer = Buffer.from(await zip.close());
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (
    await chooser
  ).setFiles({
    name: "private.epub",
    mimeType: "application/epub+zip",
    buffer,
  });
  await expect(page.locator("article p")).toHaveCount(2);
}
async function select(page: Page, i: number, word: string) {
  const w = page.locator("article p").nth(i).getByText(word, { exact: true });
  await w.tap();
  await w.tap();
}
test("actual local demo, retry, paragraph reuse and exact word context", async ({
  page,
}) => {
  const posts: unknown[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") posts.push(r.postDataJSON());
  });
  await importBook(page);
  await page.getByRole("button", { name: "Reading controls" }).tap();
  await page.getByRole("button", { name: "Paragraph help", exact: true }).tap();
  const dialog = page.getByRole("dialog");
  const close = dialog.getByLabel("Close");
  await expect(dialog.getByText("Show demo")).toBeVisible();
  expect(posts).toEqual([]);
  await page.route("**/api/help", (route) => route.fulfill({ status: 502 }), {
    times: 1,
  });
  await dialog.getByText("Show demo").tap();
  await dialog.getByText("Retry").tap();
  await expect(dialog.getByText("einsteigen", { exact: true })).toBeVisible();
  await dialog.getByText("Hints").tap();
  await dialog.getByText("Another hint").tap();
  await expect(dialog.getByText(/trennbares/)).toBeVisible();
  await expect(dialog.getByText("He got on the train.")).toHaveCount(0);
  await dialog.getByText("Translation").tap();
  await expect(dialog.getByText("He got on the train.")).toBeVisible();
  await close.tap();
  for (const part of ["stieg", "ein"]) {
    await select(page, 0, part);
    await expect(dialog.locator("h3")).toHaveText("einsteigen");
    await close.tap();
  }
  expect(posts).toEqual(Array(2).fill({ paragraph: train, selection: null }));
  await select(page, 1, "stieg");
  await dialog.getByText("Show demo").tap();
  await expect(dialog.locator("h3")).toHaveText("steigen");
  expect(posts[2]).toEqual({
    paragraph: price,
    selection: { start: 10, end: 15 },
  });
});
test("simulated live consent, delayed response and malformed output", async ({
  page,
}) => {
  let calls = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/help", async (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: "live" });
    calls++;
    if (calls === 1) {
      await gate;
      return route.fulfill({
        json: {
          terms: [
            {
              lemma: "einsteigen",
              german: "Beispiel",
              english: "board",
              parts: [{ id: 1, form: "stieg" }],
            },
          ],
        },
      });
    }
    return route.fulfill({ json: { terms: [] } });
  });
  await importBook(page);
  await select(page, 0, "stieg");
  const dialog = page.getByRole("dialog");
  const send = dialog.getByText("Send paragraph to OpenAI");
  await expect(send).toBeVisible();
  expect(calls).toBe(0);
  await send.tap();
  await expect(dialog.getByRole("status")).toBeVisible();
  await dialog.getByLabel("Close").tap();
  await select(page, 1, "stieg");
  await expect(send).toBeVisible();
  release();
  await send.tap();
  await expect(dialog.getByText("Retry")).toBeVisible();
  await expect(dialog.locator("h3")).toHaveCount(0);
  expect(calls).toBe(2);
});

test("server rejects cross-origin, wrong mode, extra metadata and invalid offsets", async ({
  request,
  baseURL,
}) => {
  const data = { paragraph: train, selection: null };
  const headers = { origin: baseURL!, "x-lesy-mode": "demo" };
  for (const [origin, mode] of [
    ["https://example.invalid", "demo"],
    [baseURL!, "live"],
  ]) {
    const r = await request.post("/api/help", {
      headers: { origin, "x-lesy-mode": mode },
      data,
    });
    expect(r.status()).toBe(403);
  }
  for (const invalid of [
    { ...data, title: "private" },
    { ...data, selection: { start: 1, end: 3 } },
    { ...data, paragraph: "a".repeat(3001) },
  ]) {
    const r = await request.post("/api/help", { headers, data: invalid });
    expect(r.status()).toBe(400);
  }
});

test("a disabled provider keeps all paragraph tabs without sending the passage", async ({
  page,
}) => {
  const methods: string[] = [];
  await page.route("**/api/help", (route) => {
    methods.push(route.request().method());
    return route.fulfill({ json: "off" });
  });
  await importBook(page);
  await page.getByRole("button", { name: "Reading controls" }).tap();
  await page.getByRole("button", { name: "Paragraph help" }).tap();
  const sheet = page.getByRole("dialog");
  for (const name of ["Vocabulary", "Hints", "Translation"]) {
    await sheet.getByRole("tab", { name }).tap();
    await expect(sheet.getByRole("tabpanel", { name })).toContainText(
      "Live help isn’t enabled",
    );
  }
  await expect(sheet).not.toContainText(train);
  expect(methods).toEqual(["GET"]);
});
