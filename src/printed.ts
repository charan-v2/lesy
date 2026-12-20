import type { Book } from "./reader";
import { preliminary, type Location } from "./navigation";

export type PrintedLink = { start: number; end: number; target: Location };
export type Printed = {
  starts: number[];
  links: Record<number, PrintedLink[]>;
};
export type SourceLink = Omit<PrintedLink, "target"> & { target?: Location };
const title = /^(?:table of contents|contents|inhalt|inhaltsverzeichnis)$/i;
const key = (label: string) =>
  label.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

// Old records have prose and sometimes an authored index, but no anchor markup.
// Only match entire rows inside a recognizable list, never ordinary prose.
export function printedContents(
  book: Book,
  marked = new Set<number>(),
  anchors = new Map<number, SourceLink[]>(),
  ends = new Set<number>(),
  printedRows?: Set<number>,
): Printed {
  const labels = new Map<string, Location | null>();
  const destinations = new Set<number>();
  for (const row of book.contents ?? []) {
    const name = key(row.label);
    const prior = labels.get(name);
    labels.set(
      name,
      prior === undefined
        ? { block: row.block, offset: row.offset }
        : prior?.block === row.block && prior.offset === row.offset
          ? prior
          : null,
    );
    destinations.add(row.block);
    if (!row.offset && title.test(row.label.trim())) marked.add(row.block);
  }
  const starts: number[] = [];
  const links: Printed["links"] = {};
  const { passages } = book;
  // A legacy list may begin with an unindexed credit or title page.
  // Look only through short rows, stopping at the next section.
  function nearbyEntry(i: number, needed = 1) {
    for (let j = i + 1; j < Math.min(i + 7, passages.length); j++) {
      const row = passages[j];
      if (row.spine !== passages[i].spine || destinations.has(j) || ends.has(j))
        break;
      if (
        anchors.has(j) ||
        labels.has(key(row.text)) ||
        preliminary.test(row.text)
      ) {
        if (--needed === 0) return true;
        continue;
      }
      if (row.heading || row.text.length > 80) break;
    }
    return false;
  }
  let inside = false;
  for (let i = 0; i < passages.length; i++) {
    const p = passages[i];
    const label = key(p.text);
    const source = anchors.get(i);
    const named = title.test(label);
    const previous = passages[i - 1];
    if (previous?.spine !== p.spine || destinations.has(i) || ends.has(i))
      inside = false;
    // A heading alone or a footer link named Contents is not a list.
    const begins = named && (marked.has(i) || (!source && nearbyEntry(i, 2)));
    if (begins || marked.has(i)) {
      // A heading may precede a marked list instead of being inside it.
      if (!(
        previous?.spine === p.spine &&
        title.test(key(previous.text)) &&
        starts.at(-1) === i - 1
      ))
        starts.push(i);
      inside = true;
      if (begins || (!source && p.heading)) continue;
    }
    if (!inside) continue;
    if (source) {
      printedRows?.add(i);
      // A broken or external href cannot fall back to a similarly named chapter.
      const valid = source.filter(
        (a): a is PrintedLink => a.target !== undefined && a.target.block !== i,
      );
      if (valid.length) links[i] = valid;
    } else if (!p.heading && labels.has(label)) {
      const target = labels.get(label);
      if (target && target.block !== i)
        links[i] = [{ start: 0, end: p.text.length, target }];
    } else if (
      !marked.has(i) &&
      !preliminary.test(label) &&
      (p.heading || p.text.length > 80 || !nearbyEntry(i))
    )
      inside = false;
  }
  return { starts, links };
}
