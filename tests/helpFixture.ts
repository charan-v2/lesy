import { expect, type Page } from "@playwright/test";
import { ZipWriter, Uint8ArrayWriter, TextReader } from "@zip.js/zip.js";

export const train = "Er stieg in den Zug ein.";
export const price = "Der Preis stieg um ein Prozent.";
export async function importBook(page: Page) {
  const zip = new ZipWriter(new Uint8ArrayWriter());
  for (const [name, data] of Object.entries({
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<container><rootfile full-path="book.opf"/></container>',
    "book.opf":
      '<package><metadata><dc:title>Private title</dc:title></metadata><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>',
    "a.xhtml":
      "<html><body><p>" +
      train +
      "</p><p>" +
      price +
      "</p><p>Die Bank stand vor der Bank.</p></body></html>",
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
  await expect(page.locator("article p")).toHaveCount(3);
}
export async function select(page: Page, i: number, word: string) {
  const w = page.locator("article p").nth(i).getByText(word, { exact: true });
  await w.tap();
  await w.tap();
}
