import { it, expect } from "vitest";
import { navFixture } from "../tests/navFixture";
import { contents } from "./navigation";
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
