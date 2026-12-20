import {
  printedRun,
  recoverOpenings,
  type NavigationEntry,
  type PrintedEntry,
} from "./openings";
import { presentation, pictures, type Layout } from "./folioLayout";
import { splitRepair } from "./split";
import {
  declared,
  isContents,
  resolveTarget,
  combine,
  localLink,
  type Chapter,
  type Targets,
  type Location,
} from "./navigation";
import { ZipReader, Uint8ArrayReader, TextWriter } from "@zip.js/zip.js";
import { printedContents, type Printed, type SourceLink } from "./printed";
import { dc, epubXml } from "./epubXml";

export type Passage = {
  spine: number;
  paragraph: number;
  heading: boolean;
  pageBefore?: boolean;
  text: string;
};
export type Book = {
  title: string;
  passages: Passage[];
  contents?: Chapter[];
  printed?: Printed;
  layout?: Layout;
};
export function words(text: string) {
  return Array.from(
    new Intl.Segmenter("de", { granularity: "word" }).segment(text),
  );
}

// Parse as data only. No book nodes, URLs or styles enter the browser DOM.
function parse(xml: string, rich = false) {
  const style = rich ? presentation() : undefined;
  const parser = epubXml();
  const anchors = new Map<string, Location>();
  const marks = new Set<number>();
  const ends = new Set<number>();
  const breaks = new Set<number>();
  let depth = 0,
    region = 0;
  const guide: string[] = [];
  const links: { block: number; start: number; end: number; href: string }[] =
    [];
  let href: string | undefined;
  let nav = "",
    ncx = "",
    toc = "";
  const items = new Map<string, string>(),
    order: string[] = [],
    blocks: { heading: boolean; text: string }[] = [];
  let path = "",
    title = "",
    inTitle = false,
    body = false,
    skip = 0,
    heading = false,
    buffer = "";
  function flush() {
    const text = buffer.replace(/\s+/gu, " ").trim();
    // Offsets in the final text exclude leading and trailing whitespace.
    if (href !== undefined || links.at(-1)?.block === blocks.length) {
      const trim = buffer.length - buffer.trimStart().length;
      for (
        let i = links.length - 1;
        i >= 0 && links[i].block === blocks.length;
        i--
      ) {
        const l = links[i];
        l.start = Math.max(0, l.start - trim);
        l.end = Math.min(text.length, l.end - trim);
        if (l.end <= l.start) links.splice(i, 1);
      }
    }
    if (text) blocks.push({ heading, text });
    buffer = "";
  }
  const boundary = /^(p|div|section|article|li|blockquote|h[1-6]|td)$/;
  function remember(a: Record<string, string>, name: string) {
    // A legacy named anchor can coexist with a different XML ID. Empty
    // markers point at the next retained text, even between two blocks.
    for (const id of [a.id, a["xml:id"], name === "a" ? a.name : undefined]) {
      if (id && !anchors.has(id) && anchors.size < 50000) {
        anchors.set(id, {
          block: blocks.length,
          offset: buffer.trimStart().length,
        });
      }
    }
  }
  parser.on("opentag", ({ local: name, uri, attributes }) => {
    if (skip) {
      skip++;
      return;
    }
    const a: Record<string, string> = Object.create(null);
    for (const attr of Object.values(attributes)) a[attr.name] = attr.value;
    if (name === "html") remember(a, name);
    if (
      /^(script|style|svg|iframe|object|audio|video|noscript)$/.test(name) ||
      a.hidden !== undefined
    ) {
      if (body && !/^(script|style|iframe|noscript)$/.test(name))
        remember(a, name);
      skip++;
      return;
    }
    depth++;
    if (name === "reference" && a.type === "toc" && a.href) guide.push(a.href);
    if (name === "rootfile" && !path) path = a["full-path"];
    if (name === "item") {
      items.set(a.id, a.href);
      if (a.properties?.split(/\s+/).includes("nav")) nav = a.href;
      if (a["media-type"] === "application/x-dtbncx+xml") ncx = a.href;
    }
    if (name === "spine") toc = a.toc;
    if (name === "itemref") order.push(a.idref);
    if (name === "title" && uri === dc) inTitle = true;
    if (name === "body") body = true;
    if (body && name === "br" && !buffer.endsWith(" ")) buffer += " ";
    if (body && boundary.test(name)) {
      flush();
      heading = name.startsWith("h");
      if (
        a.style
          ?.split(";")
          .some((rule) =>
            /^\s*(?:page-)?break-before\s*:\s*(?:always|page)\s*(?:!important)?\s*$/i.test(
              rule,
            ),
          )
      )
        breaks.add(blocks.length);
    }
    if (body) {
      remember(a, name);
      style?.open(blocks.length, name, a);
      if (name === "a") href = a.href;
      else if (
        !buffer.trim() &&
        (isContents(attributes) ||
          /^(?:toc|table[-_]?of[-_]?contents|inhaltsverzeichnis)$/i.test(
            a.id ?? "",
          ))
      ) {
        marks.add(blocks.length);
        if (!region && /^(nav|section|article|body)$/.test(name))
          region = depth;
      }
    }
  });
  function append(value: string) {
    if (!skip) {
      if (body) {
        const chunk = value.replace(/\s+/gu, " ");
        const start = buffer.length;
        buffer += buffer.endsWith(" ") ? chunk.trimStart() : chunk;
        style?.append(blocks.length, buffer, buffer.length - start);
        if (href !== undefined && buffer.length > start) {
          const prev = links.at(-1);
          if (
            prev &&
            prev.block === blocks.length &&
            (prev.end === start ||
              (prev.end === start - 1 && buffer[prev.end] === " ")) &&
            prev.href === href
          )
            prev.end = buffer.length;
          else
            links.push({
              block: blocks.length,
              start,
              end: buffer.length,
              href,
            });
        }
      }
      if (inTitle) title += value;
    }
  }
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", ({ local: name, uri }) => {
    if (skip) {
      skip--;
      return;
    }
    if (body) style?.close(name);
    if (name === "a") href = undefined;
    if (name === "title" && uri === dc) inTitle = false;
    if (body && (boundary.test(name) || name === "body")) {
      flush();
      heading = false;
    }
    if (region === depth) {
      ends.add(blocks.length);
      region = 0;
    }
    depth--;
    if (name === "body") body = false;
  });
  parser.write(xml).close();
  return {
    path,
    title,
    items,
    order,
    blocks,
    anchors,
    links,
    style,
    breaks,
    marks,
    ends,
    guide,
    nav,
    ncx: items.get(toc) ?? ncx,
  };
}

export class BookError extends Error {}
const limit = 20 * 1024 * 1024;
export async function openBook(file: Blob, rich = false): Promise<Book> {
  if (file.size > limit)
    throw new BookError("Choose an EPUB file up to 20 MiB.");
  const zip = new ZipReader(
    new Uint8ArrayReader(new Uint8Array(await file.arrayBuffer())),
    { useWebWorkers: false },
  );
  try {
    const entries = await zip.getEntries();
    if (
      entries.some(
        (e) => e.encrypted || e.filename === "META-INF/encryption.xml",
      )
    )
      throw new BookError(
        "Encrypted books are unsupported. Choose a DRM-free EPUB.",
      );
    let remaining = limit;
    async function read(path: string) {
      const entry = entries.find((e) => e.filename === path);
      if (!entry || entry.directory) throw Error();
      if (entry.uncompressedSize > remaining)
        throw new BookError(
          "The expanded book exceeds the 20 MiB preview limit.",
        );
      remaining -= entry.uncompressedSize;
      return entry.getData(new TextWriter(), { checkSignature: true });
    }
    if ((await read("mimetype")) !== "application/epub+zip") throw Error();
    const { path } = parse(await read("META-INF/container.xml"));
    const { title, items, order, nav, ncx, guide } = parse(await read(path));
    const passages: Passage[] = [];
    const targets: Targets = new Map();
    const marked = new Set<number>();
    const ends = new Set<number>();
    const sources = new Map<number, SourceLink[]>();
    const pending: {
      base: string;
      start: number;
      links: ReturnType<typeof parse>["links"];
    }[] = [];
    const layout: Layout = {};
    const images = new Map<
      number,
      { base: string; src: string; alt: string }
    >();
    let length = 0;
    for (const [spine, id] of order.entries()) {
      const href = items.get(id);
      if (!href) throw Error();
      const filePath = localLink(path, href).path;
      let chapter;
      try {
        chapter = parse(await read(filePath), rich);
      } catch (error) {
        if (href === nav) continue;
        throw error;
      }
      const { blocks, anchors } = chapter;
      for (const block of chapter.marks)
        if (block < blocks.length) marked.add(passages.length + block);
      for (const block of chapter.ends) ends.add(passages.length + block);
      if (chapter.links.length)
        pending.push({
          base: filePath,
          start: passages.length,
          links: chapter.links,
        });
      if (!blocks.length && !targets.has(filePath))
        targets.set(filePath, new Map());
      if (blocks.length && !targets.get(filePath)?.size) {
        const start = passages.length;
        const points = new Map<string, Location>([
          ["", { block: start, offset: 0 }],
        ]);
        for (const [id, point] of anchors) {
          if (point.block < blocks.length)
            points.set(id, {
              block: start + point.block,
              offset: point.offset,
            });
        }
        targets.set(filePath, points);
      }
      for (const [paragraph, block] of blocks.entries()) {
        const format = chapter.style?.layout[paragraph];
        if (format) layout[passages.length] = format;
        const image = chapter.style?.images.get(paragraph);
        if (image) images.set(passages.length, { base: filePath, ...image });
        length += block.text.length;
        if (length > 500000)
          throw new BookError(
            "This book exceeds the preview limit of 500,000 characters. Choose a shorter EPUB.",
          );
        if (passages.length >= 10000)
          throw new BookError(
            "This book exceeds the preview limit of 10,000 paragraphs and headings. Choose a shorter EPUB.",
          );
        const passage: Passage = { ...block, spine, paragraph };
        if (chapter.breaks.has(paragraph)) passage.pageBefore = true;
        passages.push(passage);
      }
    }
    if (!passages.length) throw Error();
    const printedLinks: (PrintedEntry & { source: SourceLink })[] = [];
    const addresses = new Map<number, string>();
    for (const { base, start, links } of pending)
      for (const link of links) {
        const block = start + link.block;
        const row = sources.get(block) ?? [];
        const source = {
          start: link.start,
          end: link.end,
          target: resolveTarget(base, link.href, targets),
        };
        row.push(source);
        printedLinks.push({ ...link, block, base, source });
        sources.set(block, row);
        if (
          !source.target &&
          link.start === 0 &&
          link.end === passages[block].text.length
        ) {
          try {
            const { path, id } = localLink(base, link.href);
            if (id) addresses.set(block, JSON.stringify([path, id]));
          } catch {
            /* Not a local reference. */
          }
        }
      }
    function mark(base: string, href: string) {
      const point = resolveTarget(base, href, targets);
      if (point && point.offset === 0) marked.add(point.block);
    }
    for (const href of guide) mark(path, href);
    let contents: Chapter[] = [];
    for (const href of new Set([nav, ncx])) {
      if (!href) continue;
      try {
        const file = localLink(path, href).path;
        const landmarks: string[] = [];
        const xml = await read(file);
        const ncxFile = href !== nav;
        const printedRows = new Set<number>();
        if (printedLinks.length) {
          printedContents(
            { title, passages, contents },
            new Set(marked),
            sources,
            ends,
            printedRows,
          );
          if (ncxFile)
            for (const block of addresses.keys())
              if (!printedRows.has(block)) addresses.delete(block);
        }
        const repair =
          ncxFile && addresses.size
            ? splitRepair(passages, targets, addresses)
            : undefined;
        const entries: NavigationEntry[] = [];
        let rows = declared(
          xml,
          ncxFile,
          file,
          targets,
          landmarks,
          (base, href, label, point) => {
            entries.push({ base, href, label, point });
            if (!point) repair?.propose(base, href, label);
          },
        );
        const run = printedRun(passages, targets, entries, printedLinks);
        if (run && !printedRows.has(run.first)) {
          const previous = passages[run.first - 1];
          // A dedicated list file can begin with a short, unmarked title.
          // In shared XHTML, respect an explicit boundary before that title.
          const includeTitle =
            previous?.spine === passages[run.first].spine &&
            (previous.paragraph === 0 ||
              previous.pageBefore ||
              previous.heading) &&
            previous.text.length <= 80 &&
            !sources.has(run.first - 1);
          marked.add(includeTitle ? run.first - 1 : run.first);
          ends.add(run.last + 1);
        }
        if (
          (ncxFile && run && recoverOpenings(passages, targets, run)) ||
          repair?.commit()
        ) {
          rows = declared(xml, true, file, targets);
          for (const { base, href, source } of printedLinks)
            source.target = resolveTarget(base, href, targets);
        }
        for (const landmark of landmarks) mark(file, landmark);
        contents = combine(contents, rows);
      } catch {
        /* Optional navigation can be missing or malformed. */
      }
    }
    const book: Book = {
      title: title.trim() || "Untitled",
      passages,
      contents,
    };
    if (rich && passages.some((p) => /\p{L}/u.test(p.text))) {
      await pictures(
        layout,
        images,
        entries.filter((e) => !e.directory),
        remaining,
      );
      book.layout = layout;
    }
    return { ...book, printed: printedContents(book, marked, sources, ends) };
  } finally {
    await zip.close();
  }
}
