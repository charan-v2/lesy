import { printedContents } from "./printed";
import { test, expect } from "vitest";
import { openBook } from "./reader";
import { convertedFixture } from "../tests/convertedFixture";

for (const kind of [
  "normal",
  "exact",
  "untitled",
  "duplicate",
  "unbracketed",
  "switched",
  "mismatch",
  "one-anchor",
  "ambiguous-swap",
  "extra-change",
  "first-swap",
] as const) {
  test("multi-block title corroboration / " + kind, async () => {
    const bytes = await convertedFixture(kind);
    const book = await openBook(new Blob([new Uint8Array(bytes)]));
    const complete = ["normal", "exact", "untitled"].includes(kind);
    const count = complete ? 14 : kind === "one-anchor" ? 1 : 2;
    expect(book.contents).toHaveLength(count);
    const printed = Object.values(book.printed!.links).flat();
    expect(printed).toHaveLength(count);
    for (const [i, row] of book.contents!.entries()) {
      const p = book.passages[row.block];
      expect(p.spine).toBe(18 - count + i);
      expect(p.paragraph).toBe(0);
      expect(row.offset).toBe(0);
      expect(printed[i].target.block).toBe(row.block);
    }
  });
}

test("an incidental Contents heading and a lone footer link do not start new pages", () => {
  const passages = [
    "Vorwort",
    "Contents",
    "Nur ein Wort.",
    "Contents",
    "Ein Hinweis.",
  ].map((text, paragraph) => ({
    text,
    paragraph,
    spine: 0,
    heading: paragraph === 1,
  }));
  const printed = printedContents(
    { title: "Seite", passages },
    new Set(),
    new Map([[3, [{ start: 0, end: 8, target: { block: 0, offset: 0 } }]]]),
  );
  expect(printed.starts).toEqual([]);
  expect(printed.links).toEqual({});
});
