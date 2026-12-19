import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { openBook } from "./reader";
import { notes, lookup } from "./sample";
it("has notes for each bundled block with terms from that passage", async () => {
  const { passages } = await openBook(
    new Blob([readFileSync("public/sample.epub")]),
  );
  expect(notes).toHaveLength(passages.length);
  notes.forEach((note, i) => {
    expect(note.translation.length).toBeGreaterThan(0);
    expect(new Set(note.hints).size).toBe(2);
    for (const term of note.terms) {
      expect(passages[i].text).toContain(term);
      expect(lookup(i, term)).toHaveLength(3);
    }
  });
  expect(lookup(2, "stieg")).toEqual(lookup(2, "ein"));
  expect(lookup(1, "ein")).not.toEqual(lookup(2, "ein"));
});
