import { ZipReader, Uint8ArrayReader, TextWriter } from "@zip.js/zip.js";
import { SaxesParser } from "saxes";

export type Passage = {
  spine: number;
  paragraph: number;
  heading: boolean;
  text: string;
};
export type Book = { title: string; passages: Passage[] };
export function words(text: string) {
  return Array.from(
    new Intl.Segmenter("de", { granularity: "word" }).segment(text),
  );
}

// Parse as data only. No book nodes, URLs or styles enter the browser DOM.
function parse(xml: string) {
  const parser = new SaxesParser();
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
  parser.on("opentag", ({ name, attributes: a }) => {
    if (
      skip ||
      /^(script|style|svg|iframe|object|audio|video|noscript)$/.test(name) ||
      a.hidden !== undefined
    ) {
      skip++;
      return;
    }
    if (name === "rootfile" && !path) path = a["full-path"];
    if (name === "item") items.set(a.id, a.href);
    if (name === "itemref") order.push(a.idref);
    if (name === "dc:title") inTitle = true;
    if (name === "body") body = true;
    if (body && name === "br") buffer += " ";
    if (body && boundary.test(name)) {
      flush();
      heading = name.startsWith("h");
    }
  });
  function append(value: string) {
    if (!skip) {
      if (body) buffer += value;
      if (inTitle) title += value;
    }
  }
  parser.on("text", append);
  parser.on("cdata", append);
  parser.on("closetag", ({ name }) => {
    if (skip) {
      skip--;
      return;
    }
    if (name === "dc:title") inTitle = false;
    if (body && (boundary.test(name) || name === "body")) {
      flush();
      heading = false;
    }
    if (name === "body") body = false;
  });
  parser.write(xml).close();
  return { path, title, items, order, blocks };
}

export class BookError extends Error {}
const limit = 20 * 1024 * 1024;
export async function openBook(file: Blob): Promise<Book> {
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
    const { title, items, order } = parse(await read(path));
    const passages: Passage[] = [];
    let length = 0;
    for (const [spine, id] of order.entries()) {
      const href = items.get(id);
      if (!href) throw Error();
      const url = new URL(href, new URL(path, "https://book.invalid/"));
      if (url.origin !== "https://book.invalid") throw Error();
      const { blocks } = parse(
        await read(decodeURIComponent(url.pathname.slice(1))),
      );
      for (const [paragraph, block] of blocks.entries()) {
        length += block.text.length;
        if (length > 500000 || passages.length >= 10000)
          throw new BookError("Choose a shorter book for this reader preview.");
        passages.push({ ...block, spine, paragraph });
      }
    }
    if (!passages.length) throw Error();
    return { title: title.trim() || "Untitled", passages };
  } finally {
    await zip.close();
  }
}
