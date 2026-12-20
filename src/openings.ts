import { localLink, type Location, type Targets } from "./navigation";
import type { Passage } from "./reader";

type Address = { base: string; href: string };
export type NavigationEntry = Address & { label: string; point?: Location };
export type PrintedEntry = Address & {
  block: number;
  start: number;
  end: number;
};

const tokens = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("ß", "ss")
    .match(/[\p{L}\p{N}]+/gu) ?? [];
const fold = (text: string) => tokens(text).join("");

function address({ base, href }: Address) {
  try {
    const { path, id } = localLink(base, href);
    return { path, id, key: JSON.stringify([path, id]) };
  } catch {
    /* Never use an invalid or external address as evidence. */
  }
}

// Index complete word prefixes spanning multiple short opening paragraphs.
// A second occurrence invalidates the key, even outside the expected run.
function openingIndex(passages: Passage[], first: number, last: number) {
  const index = new Map<string, number | null>();
  for (const [start, p] of passages.entries()) {
    if (p.paragraph !== 0 || (start >= first && start <= last)) continue;
    let prefix = "";
    for (let i = start; i < start + 4; i++) {
      const row = passages[i];
      if (i === first || !row || row.spine !== p.spine || row.text.length > 96)
        break;
      const continued = prefix.length > 0;
      for (const word of tokens(row.text)) {
        prefix += word;
        if (continued) index.set(prefix, index.has(prefix) ? null : start);
      }
    }
  }
  return index;
}

// One editorial inversion inside an otherwise identical title. Never allow
// insertion, omission, replacement, changed numbers or a partial word match.
function inversion(
  label: string,
  index: Map<string, number | null>,
  passages: Passage[],
) {
  const words = tokens(label);
  let candidate: number | undefined;
  for (let i = 1; i < words.length - 2; i++) {
    const a = words[i],
      b = words[i + 1];
    if (a === b || !/^\p{L}+$/u.test(a) || !/^\p{L}+$/u.test(b)) continue;
    const swapped = words.slice();
    swapped[i] = b;
    swapped[i + 1] = a;
    const match = index.get(swapped.join(""));
    if (match === undefined) continue;
    if (match === null || candidate !== undefined) return;
    // The swapped pair must really be two words in the opening, even
    // though typography and line wrapping may differ elsewhere.
    const prefix = words.slice(0, i).join("");
    let before = "";
    const actual = passages
      .slice(match, match + 4)
      .filter((p) => p.spine === passages[match].spine)
      .flatMap((p) => tokens(p.text));
    const position = actual.findIndex((word) => {
      if (before === prefix) return true;
      before += word;
      return false;
    });
    if (actual[position] !== b || actual[position + 1] !== a) return;
    candidate = match;
  }
  return candidate;
}

// A complete ordered copy of the publisher's navigation is strong page
// evidence even when the section has no semantic HTML or recognized title.
type Row = {
  entry: NavigationEntry;
  ref: { path: string; id: string };
  link: PrintedEntry;
  spine: number;
  title: string;
};
export function printedRun(
  passages: Passage[],
  targets: Targets,
  entries: NavigationEntry[],
  printed: PrintedEntry[],
) {
  if (entries.length < 3 || printed.length < entries.length) return;
  const byAddress = new Map<string, PrintedEntry | null>();
  for (const link of printed) {
    const ref = address(link);
    if (!ref) continue;
    const text = passages[link.block].text;
    // A cross-reference in prose is not a printed chapter row. Permit
    // a number outside the nested anchor, as in older conversions.
    if (
      !/^(?:(?:kapitel|chapter)?\d+)?$/u.test(
        fold(text.slice(0, link.start)),
      ) ||
      fold(text.slice(link.end))
    )
      continue;
    byAddress.set(ref.key, byAddress.has(ref.key) ? null : link);
  }
  const rows: Row[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const ref = address(entry);
    if (!ref || !targets.has(ref.path)) return;
    const link = byAddress.get(ref.key);
    if (!link) return;
    const p = passages[link.block];
    const previous = rows.at(-1);
    if (
      previous &&
      (previous.link.block + 1 !== link.block || previous.spine !== p.spine)
    )
      return;
    const title = fold(entry.label);
    if (!title || seen.has(title)) return;
    seen.add(title);
    if (title !== fold(p.text.slice(link.start, link.end))) return;
    rows.push({ entry, ref, link, spine: p.spine, title });
  }
  const first = rows[0].link.block;
  const last = rows.at(-1)!.link.block;
  return { first, last, rows };
}

// Prove the complete sequence before changing any target. Never derive
// destinations just from file names or the positions of surviving anchors.
export function recoverOpenings(
  passages: Passage[],
  targets: Targets,
  run: NonNullable<ReturnType<typeof printedRun>>,
) {
  const { first, last, rows } = run;
  const missing = rows.filter((row) => !row.entry.point);
  if (missing.length < 2 || rows.length - missing.length < 2) return false;
  const stale = missing[0].ref.path;
  const existingIds = new Set<string>();
  for (const file of targets.values())
    for (const id of file.keys()) if (id) existingIds.add(id);
  if (
    missing.some(
      ({ ref }) => !ref.id || stale !== ref.path || existingIds.has(ref.id),
    )
  )
    return false;
  if (rows.some(({ title }) => title.length < 9 || !/\p{L}/u.test(title)))
    return false;
  const index = openingIndex(passages, first, last);
  const starts = rows.map((row) => index.get(row.title));
  let base: number | undefined;
  let exception: number | undefined;
  for (const [i, row] of rows.entries()) {
    const start = starts[i];
    if (start === null) return;
    if (start === undefined) {
      if (row.entry.point || exception !== undefined) return;
      exception = i;
      continue;
    }
    const spine = passages[start].spine;
    if (row.entry.point) {
      const actual = passages[row.entry.point.block];
      if (actual.spine !== spine || actual.paragraph >= 4) return;
      base ??= spine - i;
    }
  }
  if (base === undefined) return;
  if (exception !== undefined) {
    if (starts[exception - 1] == null || starts[exception + 1] == null) return;
    starts[exception] = inversion(rows[exception].entry.label, index, passages);
  }
  for (const [i, start] of starts.entries()) {
    if (start == null || passages[start].spine !== base + i) return;
  }
  for (const [i, row] of rows.entries()) {
    if (!row.entry.point)
      targets
        .get(row.ref.path)!
        .set(row.ref.id, { block: starts[i]!, offset: 0 });
  }
  return true;
}
