import { readFileSync } from "node:fs";
import { it, expect } from "vitest";
import { openBook, words } from "./reader";
import { supported } from "./practice";
import { ZipWriter, BlobWriter, TextReader } from "@zip.js/zip.js";
it("follows the spine and preserves exact inline ranges", async () => {
  const { passages } = await openBook(
    new Blob([readFileSync("public/sample.epub")]),
  );
  expect(passages[0].text).toBe("Am Bahnhof");
  expect(passages.at(-2)?.text).toBe("Am Meer");
  const offsets = (i: number) =>
    words(passages[i].text)
      .filter((w) => w.isWordLike)
      .map((w) => [w.segment, w.index]);
  expect(offsets(1)).toEqual(
    expect.arrayContaining([
      ["Licht", 4],
      ["Licht", 20],
      ["Über", 27],
    ]),
  );
  expect(offsets(2)).toEqual(
    expect.arrayContaining([
      ["stieg", 3],
      ["ein", 20],
    ]),
  );
});
it("rejects encrypted archives", async () => {
  const zip = new ZipWriter(new BlobWriter());
  await zip.add("META-INF/encryption.xml", new TextReader(""));
  await expect(openBook(await zip.close())).rejects.toThrow("Encrypted");
});
it("discards active markup and joins words across inline boundaries", async () => {
  const zip = new ZipWriter(new BlobWriter());
  for (const [path, data] of Object.entries({
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<container><rootfile full-path="package.opf"/></container>',
    "package.opf":
      '<package><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>',
    "a.xhtml":
      '<html><body onload="bad()"><p>Gr<em>ü</em>ße<script>bad()</script><img src="https://example.invalid/x"/><br/>aus Berlin</p></body></html>',
  }))
    await zip.add(path, new TextReader(data));
  const book = await openBook(await zip.close());
  expect(book.passages.map((p) => p.text)).toEqual(["Grüße aus Berlin"]);
});

it("BOOK-2 · the historical sample contains no eligible practice passage", async () => {
  const book = await openBook(new Blob([readFileSync("public/grimm.epub")]));
  expect(book.title).toBe("Zwei Märchen");
  expect(book.contents).toHaveLength(3);
  expect(
    book.passages.some(({ text }) =>
      supported({ paragraph: text, selection: null }),
    ),
  ).toBe(false);
});
