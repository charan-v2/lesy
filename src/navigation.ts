import { SaxesParser } from "saxes";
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

type Link = { label: string; href: string; depth: number };
function links(xml: string, ncx: boolean) {
  const parser = new SaxesParser();
  const out: Link[] = [],
    stack: Link[] = [];
  let inside = 0,
    level = 0,
    depth = 0,
    caption: Link | undefined;
  parser.on("opentag", ({ attributes: a, name: raw }) => {
    const name = raw.split(":").pop();
    level++;
    if (
      !inside &&
      (ncx
        ? name === "navMap"
        : name === "nav" &&
          (/\btoc\b/.test(a["epub:type"] ?? "") || a.role === "doc-toc"))
    )
      inside = level;
    if (!inside) return;
    if (ncx) {
      if (name === "navPoint") {
        const point = { label: "", href: "", depth: stack.length };
        stack.push(point);
        out.push(point);
      }
      if (name === "navLabel") caption = stack.at(-1);
      if (name === "content" && stack.length) stack.at(-1)!.href = a.src ?? "";
    } else {
      if (name === "ol") depth++;
      if (name === "a") {
        caption = {
          label: "",
          href: a.href ?? "",
          depth: Math.max(0, depth - 1),
        };
        out.push(caption);
      }
    }
    if (out.length > 10000) throw Error();
  });
  function append(text: string) {
    if (caption) caption.label += text;
  }
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", (tag) => {
    const name = tag.name.split(":").pop();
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
) {
  const result: Chapter[] = [];
  for (const link of links(xml, ncx)) {
    const label = link.label.replace(/\s+/g, " ").trim().slice(0, 240);
    if (!label) continue;
    try {
      const { path, id } = localLink(base, link.href);
      const point = targets.get(path)?.get(id);
      if (point)
        result.push({ ...point, label, depth: Math.min(3, link.depth) });
    } catch {
      /* A bad URI must not discard the rest of the table. */
    }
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
