import { epub, epubXml } from "./epubXml";
import type { SaxesTagNS } from "saxes";
import type { Book } from "./reader";

export type Location = { block: number; offset: number };
export type Chapter = Location & { label: string; depth: number };
export type Targets = Map<string, Map<string, Location>>;

// Resolve inside the archive only. Neither documents nor links are fetched.
export function localLink(base: string, href: string) {
  if (
    !href.trim() ||
    /^(?:[a-z][\w+.-]*:|\/\/)/i.test(href.trim()) ||
    href.includes("\\")
  )
    throw Error();
  const url = new URL(
    href,
    "https://book.invalid/" + base.split("/").map(encodeURIComponent).join("/"),
  );
  if (url.origin !== "https://book.invalid" || url.search) throw Error();
  return {
    path: decodeURIComponent(url.pathname.slice(1)),
    id: decodeURIComponent(url.hash.slice(1)),
  };
}

export function isContents(a: SaxesTagNS["attributes"]) {
  return (
    a.role?.value === "doc-toc" ||
    Object.values(a).some(
      (attr) =>
        attr.uri === epub &&
        attr.local === "type" &&
        attr.value.split(/\s+/).includes("toc"),
    )
  );
}

export function resolveTarget(base: string, href: string, targets: Targets) {
  try {
    const { path, id } = localLink(base, href);
    return targets.get(path)?.get(id);
  } catch {
    return undefined;
  }
}

type Link = { label: string; href: string; depth: number; fallback?: string };
function links(xml: string, ncx: boolean, landmarks: string[]) {
  const parser = epubXml();
  const out: Link[] = [],
    stack: Link[] = [];
  let inside = 0,
    level = 0,
    depth = 0,
    caption: Link | undefined;
  parser.on("opentag", ({ attributes: a, local: name }) => {
    level++;
    if (!ncx && name === "a" && a.href && isContents(a))
      landmarks.push(a.href.value);
    if (!inside && (ncx ? name === "navMap" : name === "nav" && isContents(a)))
      inside = level;
    if (!inside) return;
    if (ncx) {
      if (name === "navPoint") {
        const point = { label: "", href: "", depth: stack.length };
        stack.push(point);
        out.push(point);
      }
      if (name === "navLabel") caption = stack.at(-1);
      if (name === "content" && stack.length)
        stack.at(-1)!.href = a.src?.value ?? "";
    } else {
      if (name === "ol") depth++;
      if (name === "a") {
        caption = {
          label: "",
          href: a.href?.value ?? "",
          fallback: a["aria-label"]?.value || a.title?.value,
          depth: Math.max(0, depth - 1),
        };
        out.push(caption);
      }
    }
    if (caption && name === "img" && a.alt && !caption.fallback)
      caption.fallback = a.alt.value;
    if (out.length > 10000) throw Error();
  });
  function append(text: string) {
    if (caption) caption.label += text;
  }
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", (tag) => {
    const name = tag.local;
    if (inside) {
      if (name === (ncx ? "navLabel" : "a")) caption = undefined;
      if (ncx && name === "navPoint") stack.pop();
      if (!ncx && name === "ol") depth--;
      if (level === inside) inside = 0;
    }
    level--;
  });
  parser.write(xml).close();
  return out;
}

export function declared(
  xml: string,
  ncx: boolean,
  base: string,
  targets: Targets,
  landmarks: string[] = [],
  visit?: (base: string, href: string, label: string, point?: Location) => void,
) {
  const result: Chapter[] = [];
  for (const link of links(xml, ncx, landmarks)) {
    const label = (link.label.trim() || link.fallback || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 240);
    if (!label) continue;
    const point = resolveTarget(base, link.href, targets);
    if (point) result.push({ ...point, label, depth: Math.min(3, link.depth) });
    visit?.(base, link.href, label, point);
  }
  return result;
}

export function contents(book: Book): Chapter[] {
  if (book.contents?.length) return book.contents;
  const fallback: Chapter[] = [];
  book.passages.forEach((p, block) => {
    const first = book.passages[block - 1]?.spine !== p.spine;
    if (first || p.heading)
      fallback.push({
        block,
        offset: 0,
        label: p.heading ? p.text.slice(0, 240) : "Chapter " + (p.spine + 1),
        depth: first ? 0 : 1,
      });
  });
  return fallback;
}

// A usable nav can still be partial. Keep its labels and nesting for shared
// locations, then fill in missing destinations in spine and text order.
export function combine(primary: Chapter[], additional: Chapter[]) {
  if (!primary.length) return additional;
  const key = (row: Chapter) => row.block + ":" + row.offset;
  const seen = new Set(primary.map(key));
  const extra = additional.filter((row) => {
    const location = key(row);
    if (seen.has(location)) return false;
    seen.add(location);
    return true;
  });
  if (!extra.length) return primary;
  return [...primary, ...extra].sort(
    (a, b) => a.block - b.block || a.offset - b.offset,
  );
}

export const preliminary =
  /^(cover|front cover|umschlag|einband|titel|titelseite|title page|copyright|impressum|widmung|dedication|inhalt|inhaltsverzeichnis|contents|table of contents|front matter)$/i;

// Only publisher targets at the beginning of a block can safely split columns.
// Common preliminary pages are often listed at the same depth as chapters.
export function chapterStarts(book: Book) {
  const starts = new Set<number>();
  book.passages.forEach((p, i) => {
    if (i > 0 && p.pageBefore) starts.add(i);
  });

  for (const { block, offset, depth, label } of book.contents ?? []) {
    if (
      block > 0 &&
      offset === 0 &&
      depth === 0 &&
      !preliminary.test(label.trim()) &&
      label !== book.title
    )
      starts.add(block);
  }
  return starts;
}
