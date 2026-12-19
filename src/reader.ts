import {
  declared,
  combine,
  localLink,
  type Chapter,
  type IndexCheck,
  type Targets,
  type Location,
} from "./navigation";
import { ZipReader, Uint8ArrayReader, TextWriter } from "@zip.js/zip.js";
import { SaxesParser } from "saxes";

export type Passage = {
  spine: number;
  paragraph: number;
  heading: boolean;
  text: string;
};
export type Book = { title: string; passages: Passage[]; contents?: Chapter[] };
export function words(text: string) {
  return Array.from(
    new Intl.Segmenter("de", { granularity: "word" }).segment(text),
  );
}

// Parse as data only. No book nodes, URLs or styles enter the browser DOM.
function parse(xml: string) {
  const parser = new SaxesParser();
  const anchors = new Map<string, Location>();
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
  parser.on("opentag", ({ name: raw, attributes: a }) => {
    const name = raw.split(":").pop()!;
    if (skip) {
      skip++;
      return;
    }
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
    if (name === "rootfile" && !path) path = a["full-path"];
    if (name === "item") {
      items.set(a.id, a.href);
      if (a.properties?.split(/\s+/).includes("nav")) nav = a.href;
      if (a["media-type"] === "application/x-dtbncx+xml") ncx = a.href;
    }
    if (name === "spine") toc = a.toc;
    if (name === "itemref") order.push(a.idref);
    if (raw === "dc:title") inTitle = true;
    if (name === "body") body = true;
    if (body && name === "br" && !buffer.endsWith(" ")) buffer += " ";
    if (body && boundary.test(name)) {
      flush();
      heading = name.startsWith("h");
    }
    if (body) remember(a, name);
  });
  function append(value: string) {
    if (!skip) {
      if (body) {
        const chunk = value.replace(/\s+/gu, " ");
        buffer += buffer.endsWith(" ") ? chunk.trimStart() : chunk;
      }
      if (inTitle) title += value;
    }
  }
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", ({ name: raw }) => {
    const name = raw.split(":").pop()!;
    if (skip) {
      skip--;
      return;
    }
    if (raw === "dc:title") inTitle = false;
    if (body && (boundary.test(name) || name === "body")) {
      flush();
      heading = false;
    }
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
    nav,
    ncx: items.get(toc) ?? ncx,
  };
}

export class BookError extends Error {}
const limit = 20 * 1024 * 1024;
export async function openBook(
  file: Blob,
  checks: IndexCheck[] = [],
): Promise<Book> {
  if (file.size > limit)
    throw new BookError("Choose an EPUB smaller than 20 MB.");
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
        throw new BookError("Expanded book text exceeds 20 MB.");
      remaining -= entry.uncompressedSize;
      return entry.getData(new TextWriter(), { checkSignature: true });
    }
    if ((await read("mimetype")) !== "application/epub+zip") throw Error();
    const { path } = parse(await read("META-INF/container.xml"));
    const { title, items, order, nav, ncx } = parse(await read(path));
    const passages: Passage[] = [];
    const targets: Targets = new Map();
    let length = 0;
    for (const [spine, id] of order.entries()) {
      const href = items.get(id);
      if (!href) throw Error();
      const filePath = localLink(path, href).path;
      let chapter;
      try {
        chapter = parse(await read(filePath));
      } catch (error) {
        if (href === nav) continue;
        throw error;
      }
      const { blocks, anchors } = chapter;
      if (blocks.length && !targets.has(filePath)) {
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
        length += block.text.length;
        if (length > 500000 || passages.length >= 10000)
          throw new BookError("Choose a shorter book for this reader preview.");
        passages.push({ ...block, spine, paragraph });
      }
    }
    if (!passages.length) throw Error();
    let contents: Chapter[] = [];
    for (const href of new Set([nav, ncx])) {
      if (!href) continue;
      const check: IndexCheck = {
        source: href === nav ? "NAV" : "NCX",
        total: 0,
        matched: 0,
        missingDocument: 0,
        missingAnchor: 0,
        invalid: 0,
        unlabeled: 0,
        unreadable: false,
      };
      checks.push(check);
      try {
        const file = localLink(path, href).path;
        const rows = declared(
          await read(file),
          href !== nav,
          file,
          targets,
          check,
        );
        contents = combine(contents, rows);
      } catch {
        check.unreadable = true;
      }
    }
    return { title: title.trim() || "Untitled", passages, contents };
  } finally {
    await zip.close();
  }
}
