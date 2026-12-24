import { describe, expect, it } from "vitest";
import { sentenceRanges } from "./sentenceHelp";
import { planSentenceBatch } from "./sentenceBatch";

function sentence(text: string, index: number) {
  const range = sentenceRanges(text)[index];
  if (!range) throw new Error("Missing test sentence");
  return range;
}

describe("AI-37 · bounded sentence batch planner", () => {
  it("uses the same paragraph-start batch whichever sentence is selected", () => {
    const text = "Er trug die Flasche. Sie war leer.";
    const first = planSentenceBatch(text, sentence(text, 0));
    const second = planSentenceBatch(text, sentence(text, 1));

    expect(first?.sentences).toEqual(sentenceRanges(text));
    expect(second?.sentences).toEqual(first?.sentences);
  });

  it("partitions twelve sentences from the paragraph start at both limits", () => {
    const words = (count: number) => Array(count).fill("Wort").join(" ");
    const text = [
      `${words(17)}.`,
      `${words(17)}.`,
      `${words(18)}.`,
      `${words(16)}.`,
      ...Array.from({ length: 8 }, (_, index) => `Satz${index + 1}.`),
    ].join(" ");
    const ranges = sentenceRanges(text);
    expect(ranges).toHaveLength(12);

    expect(planSentenceBatch(text, ranges[0])?.sentences).toEqual(
      ranges.slice(0, 2),
    );
    expect(planSentenceBatch(text, ranges[1])?.sentences).toEqual(
      ranges.slice(0, 2),
    );
    expect(planSentenceBatch(text, ranges[2])?.sentences).toEqual(
      ranges.slice(2, 4),
    );
    expect(planSentenceBatch(text, ranges[10])?.sentences).toEqual(
      ranges.slice(10, 12),
    );
  });

  it("keeps an individually oversized sentence alone", () => {
    const text = `${"Wort ".repeat(70).trim()}. Danach geht sie.`;
    const ranges = sentenceRanges(text);
    expect(planSentenceBatch(text, ranges[0])?.sentences).toEqual([
      ranges[0],
    ]);
  });

  it("counts sentence characters without counting inter-sentence whitespace", () => {
    const text = `${"Wort ".repeat(30).trim()}.${" ".repeat(200)}Danach kommt sie.`;
    const ranges = sentenceRanges(text);
    expect(ranges[0].end - ranges[0].start + ranges[1].end - ranges[1].start)
      .toBeLessThanOrEqual(320);
    expect(planSentenceBatch(text, ranges[0])?.sentences).toEqual(ranges);
  });

  it("includes exactly 320 sentence characters but splits above the limit", () => {
    const atLimit = `${"A".repeat(159)}. ${"B".repeat(159)}.`;
    const overLimit = `${"A".repeat(159)}. ${"B".repeat(160)}.`;
    const atRanges = sentenceRanges(atLimit);
    const overRanges = sentenceRanges(overLimit);
    expect(atRanges.map(({ start, end }) => end - start)).toEqual([160, 160]);
    expect(overRanges.map(({ start, end }) => end - start)).toEqual([160, 161]);
    expect(planSentenceBatch(atLimit, atRanges[0])?.sentences).toEqual(atRanges);
    expect(planSentenceBatch(overLimit, overRanges[0])?.sentences).toEqual([
      overRanges[0],
    ]);
  });

  it("does not plan an unrelated or invalid sentence", () => {
    expect(
      planSentenceBatch("Er kommt. Sie geht.", { start: 1, end: 8 }),
    ).toBeUndefined();
  });
});
