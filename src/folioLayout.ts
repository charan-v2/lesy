import { Uint8ArrayWriter, type FileEntry } from "@zip.js/zip.js";
import { localLink } from "./navigation";

export type Format = {
  center?: boolean;
  before?: boolean;
  emphasis?: [number, number][];
  image?: { data: Blob; alt: string };
};
export type Layout = Record<number, Format>;

// Project a deliberately small set of presentation hints. Do not copy CSS,
// publisher attributes or source URLs into a browser document.
export function presentation() {
  const layout: Layout = {};
  const images = new Map<number, { src: string; alt: string }>();
  let emphasis = 0;
  function format(block: number) {
    return (layout[block] ??= {});
  }
  return {
    layout,
    images,
    open(block: number, name: string, a: Record<string, string>) {
      if (name === "i" || name === "em") emphasis++;
      if (name === "img" && a.src)
        images.set(block, { src: a.src, alt: (a.alt ?? "").slice(0, 160) });
      if (!a.style) return;
      for (const rule of a.style.split(";")) {
        if (/^\s*text-align\s*:\s*center\s*$/i.test(rule))
          format(block).center = true;
        if (/^\s*(?:page-)?break-before\s*:\s*(?:always|page)\s*$/i.test(rule))
          format(block).before = true;
      }
    },
    close(name: string) {
      if (name === "i" || name === "em") emphasis--;
    },
    append(block: number, buffer: string, count: number) {
      if (!emphasis || !count) return;
      const end = buffer.trimStart().length;
      if (end)
        (format(block).emphasis ??= []).push([Math.max(0, end - count), end]);
    },
  };
}

// Only local PNGs with bounded encoded and decoded sizes. The frame CSP
// allows blob images alone. Decorative resources never displace text imports.
export async function pictures(
  layout: Layout,
  images: Map<number, { base: string; src: string; alt: string }>,
  entries: FileEntry[],
  remaining: number,
) {
  let pixels = 4_000_000;
  const files = new Map(entries.map((e) => [e.filename, e]));
  for (const [block, { base, src, alt }] of images) {
    if (remaining <= 0 || pixels <= 0) break;
    try {
      const { path, id } = localLink(base, src);
      const file = files.get(path);
      if (id || !file || file.uncompressedSize > Math.min(remaining, 1_000_000))
        continue;
      remaining -= file.uncompressedSize;
      const bytes = await file.getData(new Uint8ArrayWriter(), {
        checkSignature: true,
      });
      const header = new DataView(
        bytes.buffer,
        bytes.byteOffset,
        bytes.byteLength,
      );
      if (
        header.getUint32(0) !== 0x89504e47 ||
        header.getUint32(4) !== 0x0d0a1a0a ||
        header.getUint32(12) !== 0x49484452
      )
        continue;
      const size = header.getUint32(16) * header.getUint32(20);
      if (!size || size > pixels) continue;
      pixels -= size;
      (layout[block] ??= {}).image = {
        data: new Blob([bytes.slice()], { type: "image/png" }),
        alt,
      };
    } catch {
      /* Optional image is missing, malformed or outside the archive. */
    }
  }
}
