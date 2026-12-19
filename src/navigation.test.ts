import { it, expect } from "vitest";
import { navFixture, chapterFixture } from "../tests/navFixture";
import { contents, declared } from "./navigation";
import { openBook } from "./reader";
it.each(["both", "ncx"] as const)(
  "resolves nested links and skips invalid targets (%s)",
  async (kind) => {
    const book = await openBook(await navFixture(kind));
    const chapters = contents(book);
    expect(chapters.map((c) => c.label)).toEqual(
      kind === "both"
        ? ["Der Beginn", "Später", "Am Hafen"]
        : ["Teil eins", "Abschnitt", "Teil zwei"],
    );
    expect(chapters.map((c) => c.depth)).toEqual([0, 1, 0]);
    expect(
      book.passages[chapters[1].block].text.slice(chapters[1].offset),
    ).toMatch(/^Sternenlicht/);
    expect(book.passages[chapters[2].block].text).toBe("Hafen");
  },
);
it.each(["missing", "malformed", "invalid"] as const)(
  "falls back for %s navigation and old stored books",
  async (kind) => {
    const book = await openBook(await navFixture(kind));
    expect(contents(book).map((c) => c.label)).toEqual(["Anfang", "Hafen"]);
    const older = {
      title: book.title,
      passages: book.passages.map((p) => ({ ...p, heading: false })),
    };
    expect(contents(older).map((c) => c.label)).toEqual([
      "Chapter 1",
      "Chapter 2",
    ]);
  },
);

it.each(["short-nav", "aliases", "markers", "split"] as const)(
  "retains all local chapter targets for %s",
  async (kind) => {
    const book = await openBook(await chapterFixture(kind));
    const rows = book.contents!;
    expect(rows).toHaveLength(15);
    rows.forEach(({ block, offset, label }, i) => {
      expect(label).toBe("Ort " + (i + 1));
      expect(book.passages[block].text.slice(offset)).toBe("Station" + (i + 1));
    });
  },
);

it("accepts accessible nav labels without guessing destinations for broken links", () => {
  const xml =
    '<nav role="doc-toc"><ol><li><a href="a.xhtml#s" aria-label="Teil eins"><img alt=""/></a></li><li><a href="a.xhtml#t"><span><img alt="Teil zwei"/></span></a></li><li><a href="a.xhtml#unknown" title="Missing"/></li><li><a href="//outside.invalid/a.xhtml#s" title="External"/></li></ol></nav>';
  const targets = new Map([
    [
      "a.xhtml",
      new Map([
        ["s", { block: 0, offset: 0 }],
        ["t", { block: 3, offset: 0 }],
      ]),
    ],
  ]);
  expect(
    declared(xml, false, "nav.xhtml", targets).map((row) => row.label),
  ).toEqual(["Teil eins", "Teil zwei"]);
});

it("keeps EPUB namespaces scoped and ignores unrelated type attributes", () => {
  const xml =
    '<html xmlns:x="http://www.idpf.org/2007/ops"><body><nav xmlns:x="urn:other" x:type="toc"><a href="a.xhtml">Wrong</a></nav><nav x:type="toc"><a href="a.xhtml">Right</a></nav></body></html>';
  const targets = new Map([
    ["a.xhtml", new Map([["", { block: 0, offset: 0 }]])],
  ]);
  expect(
    declared(xml, false, "nav.xhtml", targets).map((x) => x.label),
  ).toEqual(["Right"]);
});
it("rejects publication-defined entities, even under an XHTML doctype", () => {
  const xml =
    '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd" [<!ENTITY custom "text">]><nav role="doc-toc"><a href="a.xhtml">&custom;</a></nav>';
  expect(() => declared(xml, false, "nav.xhtml", new Map())).toThrow(
    /undefined entity/i,
  );
});
