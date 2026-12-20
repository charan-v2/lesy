import type { Paginator } from "lesy:paginator";
import type { Layout } from "./folioLayout";

// This document is constant. Only generated text nodes, controls and checked
// raster blobs are adopted into it. Neither EPUB markup nor CSS is parsed here.
const shell = `<!doctype html><html lang="de"><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src blob:; base-uri 'none'; form-action 'none'">
<style>
html,body {touch-action:pan-y pinch-zoom; user-select:none; -webkit-user-select:none; -webkit-touch-callout:none}
body{font:20px/1.58 Charter,Georgia,serif;color:#273d34;overflow-wrap:anywhere}
p,h2{margin:0 0 .85em;orphans:1;widows:1}
h2{font-size:1.5em;line-height:1.25;break-after:avoid}
.chapter-start{break-before:column;-webkit-column-break-before:always}
a{color:#215947;text-underline-offset:.18em}
.selected .prose,span.selected{background:#f6d58e;box-shadow:0 0 0 2px #f6d58e}
img{display:block;max-width:100%;margin:0 auto .4em}
</style></head><body></body></html>`;
type Events = {
  down: (e: PointerEvent) => void;
  move: (e: PointerEvent) => void;
  up: (e: PointerEvent) => void;
  cancel: () => void;
  key: (e: KeyboardEvent) => void;
  follow: (link: HTMLAnchorElement) => void;
  relocate: (
    page: number,
    count: number,
    size: number,
    turned: boolean,
  ) => void;
  fallback: () => void;
};
export function paginate(
  host: HTMLElement,
  root: HTMLElement,
  layout: Layout,
  initial: number,
  events: Events,
) {
  let view: Paginator | undefined;
  const abort = new AbortController();
  const { signal } = abort;
  const urls: string[] = [];
  function url(blob: Blob) {
    const value = URL.createObjectURL(blob);
    urls.push(value);
    return value;
  }
  function target(word: number) {
    return {
      index: 0,
      anchor: () =>
        root.querySelectorAll<HTMLElement>("[data-start]")[word] ?? 0,
    };
  }
  function attach(doc: Document) {
    if (signal.aborted) return;
    const frame = doc.defaultView?.frameElement;
    if (
      !frame ||
      frame.getAttribute("sandbox") !== "allow-same-origin" ||
      !doc.querySelector('meta[http-equiv="Content-Security-Policy"]')
    ) {
      events.fallback();
      return;
    }
    frame.setAttribute("title", "Book pages");
    doc.body.append(root);
    for (const img of root.querySelectorAll<HTMLImageElement>(
      "img[data-image]",
    )) {
      const image = layout[Number(img.dataset.image)]?.image;
      if (image) img.src = url(image.data);
    }
    // Let Lesy's pointer recognizer arbitrate holds, swipes and multitouch.
    for (const name of ["touchstart", "touchmove", "touchend"])
      doc.addEventListener(name, (e) => e.stopImmediatePropagation(), {
        capture: true,
        signal,
      });
    doc.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
    doc.addEventListener(
      "pointerdown",
      (e) => (e.isPrimary ? events.down(e) : events.cancel()),
      { signal },
    );
    doc.addEventListener("pointermove", events.move, { signal });
    doc.addEventListener("pointerup", events.up, { signal });
    doc.addEventListener("pointercancel", events.cancel, { signal });
    doc.addEventListener("keydown", events.key, { signal });
    doc.addEventListener(
      "click",
      (e) => {
        const a = (e.target as Element).closest<HTMLAnchorElement>("a");
        if (!a) return;
        e.preventDefault();
        if (!e.detail) events.follow(a);
      },
      { signal },
    );
  }
  const timeout = window.setTimeout(events.fallback, 8000);
  async function start() {
    const { Paginator } = await import("lesy:paginator");
    if (signal.aborted) return;
    const pager = (view = new Paginator());
    pager.setAttribute("gap", "0%");
    pager.setAttribute("margin", "0px");
    pager.setAttribute("max-column-count", "1");
    host.append(pager);
    // One continuous reflowable section keeps global page numbering and a
    // reversible one-to-one mapping to Lesy's legacy word ordinals.
    const src = url(new Blob([shell], { type: "text/html" }));
    pager.open({ dir: "ltr", sections: [{ load: () => src }] });
    pager.addEventListener(
      "load",
      (e) => attach((e as CustomEvent).detail.doc),
      { signal },
    );
    pager.addEventListener(
      "relocate",
      (e) => {
        if (!root.isConnected || !pager.size || pager.pages < 3) return;
        clearTimeout(timeout);
        const page = pager.page - 1;
        for (const a of root.querySelectorAll("a")) {
          const rect = a.getBoundingClientRect();
          a.inert =
            rect.right <= page * pager.size ||
            rect.left >= (page + 1) * pager.size;
        }
        events.relocate(
          page,
          pager.pages - 2,
          pager.size,
          (e as CustomEvent).detail.reason === "page",
        );
      },
      { signal },
    );
    await pager.goTo(target(initial));
  }
  start().catch(() => {
    if (!signal.aborted) events.fallback();
  });
  return {
    jump(word: number) {
      void view?.goTo(target(word)).catch(events.fallback);
    },
    turn(delta: number) {
      if (view)
        void (delta < 0 ? view.prev() : view.next()).catch(events.fallback);
    },
    destroy() {
      abort.abort();
      clearTimeout(timeout);
      if (view?.getAttribute("dir")) view.destroy();
      view?.remove();
      for (const u of urls) URL.revokeObjectURL(u);
    },
  };
}
