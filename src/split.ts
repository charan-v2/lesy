import { localLink, type Targets, type Location } from "./navigation";
import type { Passage } from "./reader";

// Some converters split a document without rewriting its NCX or printed
// fragments. Require the same broken address and caption in both sources,
// a cluster of failures and exactly one corresponding semantic heading.
const key = (s: string) =>
  s
    .normalize("NFC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^(?:chapter|kapitel) (\d+)$/, "$1");
export function splitRepair(
  passages: Passage[],
  targets: Targets,
  printed: Map<number, string>,
) {
  const headings = new Map<string, number | null>();
  const ids = new Map<string, number | null>();
  function record(
    map: Map<string, number | null>,
    name: string,
    block: number,
  ) {
    map.set(name, map.has(name) ? null : block);
  }
  for (const [i, p] of passages.entries())
    if (p.heading && !printed.has(i)) record(headings, key(p.text), i);
  for (const entries of targets.values())
    for (const [id, point] of entries) if (id) record(ids, id, point.block);
  const evidence = new Map<string, Set<string>>();
  for (const [index, url] of printed) {
    const labels = evidence.get(url) ?? new Set();
    labels.add(key(passages[index].text));
    evidence.set(url, labels);
  }
  const groups = new Map<string, Map<string, Location | null>>();
  function propose(base: string, href: string, label: string) {
    try {
      const { path, id } = localLink(base, href);
      const points = targets.get(path);
      if (!id || !points || points.has(id)) return;
      const labels = evidence.get(JSON.stringify([path, id]));
      if (labels?.size !== 1 || !labels.has(key(label))) return;
      const group = groups.get(path) ?? new Map();
      const heading = headings.get(key(label));
      // A moved ID on a paragraph is useful only with the very same full
      // caption at the start of that chapter file.
      const moved = ids.get(id);
      const block =
        heading === undefined &&
        moved != null &&
        passages[moved].paragraph === 0 &&
        key(passages[moved].text) === key(label)
          ? moved
          : heading;
      // Conflicting surviving IDs and duplicate addresses are unsafe.
      group.set(
        id,
        block != null &&
          (!ids.has(id) || ids.get(id) === block) &&
          !group.has(id)
          ? { block, offset: 0 }
          : null,
      );
      groups.set(path, group);
    } catch {
      /* Invalid and external links stay inert. */
    }
  }
  function commit() {
    let fixed = 0;
    for (const [path, group] of groups) {
      if (group.size < 2) continue;
      const seen = new Set<number>(),
        duplicates = new Set<number>();
      for (const point of group.values())
        if (point) {
          if (seen.has(point.block)) duplicates.add(point.block);
          seen.add(point.block);
        }
      for (const [id, point] of group)
        if (point && !duplicates.has(point.block)) {
          targets.get(path)!.set(id, point);
          fixed++;
        }
    }
    return fixed;
  }
  return { propose, commit };
}
