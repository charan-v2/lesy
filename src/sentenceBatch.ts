import {
  sentenceWordIds,
  sentences,
  type Query,
  type TextRange,
} from "./help.ts";

export const MAX_BATCH_WORD_IDS = 34;
export const MAX_BATCH_CHARS = 320;

export type SentenceBatch = {
  sentences: TextRange[];
  selected: TextRange;
};

export function planSentenceBatch(
  paragraph: string,
  selected: TextRange,
): SentenceBatch | undefined {
  const query: Pick<Query, "paragraph"> = { paragraph };
  const ranges = sentences(paragraph);
  const selectedIndex = ranges.findIndex(
    (range) => range.start === selected.start && range.end === selected.end,
  );
  if (selectedIndex < 0) return undefined;

  const wordCounts = ranges.map(
    (range) => sentenceWordIds(query, range).length,
  );
  for (let start = 0; start < ranges.length; ) {
    let end = start + 1;
    let wordCount = wordCounts[start];
    let charCount = ranges[start].end - ranges[start].start;
    while (
      end < ranges.length &&
      end - start < 2 &&
      wordCount + wordCounts[end] <= MAX_BATCH_WORD_IDS &&
      charCount + ranges[end].end - ranges[end].start <= MAX_BATCH_CHARS
    ) {
      wordCount += wordCounts[end];
      charCount += ranges[end].end - ranges[end].start;
      end++;
    }
    const batch = ranges.slice(start, end);
    if (selectedIndex < end)
      return { sentences: batch, selected: ranges[selectedIndex] };
    start = end;
  }
  return undefined;
}
