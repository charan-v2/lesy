import { Contents, outline, atWord } from "./Contents";
import { Imported } from "./Imported";
import { Home } from "./Home";
import { mark, sample, type Item } from "./library";
import { Companion } from "./Companion";
import { createRoot } from "react-dom/client";
import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { words, type Book, type Passage } from "./reader";
import "./style.css";

function App() {
  const [current, open] = useState<{ item: Item; book: Book }>();
  if (!current) return <Home open={open} />;
  return (
    <main>
      <Reader {...current} home={() => open(undefined)} />
    </main>
  );
}

const Text = memo(({ book }: { book: Book }) => (
  <>
    {book.passages.map(({ heading, text }, i) => {
      const Tag = heading ? "h2" : "p";
      return (
        <Tag key={i} data-index={i}>
          <span className="prose">
            {words(text).map(({ segment, index, isWordLike }) =>
              isWordLike ? (
                <span key={index} data-start={index}>
                  {segment}
                </span>
              ) : (
                segment
              ),
            )}
          </span>
        </Tag>
      );
    })}
  </>
));

type Hit = { whole: boolean; passage: Passage; start: number; end: number };
function hit(target: HTMLElement, book: Book, whole: boolean) {
  const block = target.closest<HTMLElement>("[data-index]");
  if (!block) return;
  const passage = book.passages[Number(block.dataset.index)];
  if (whole) return { whole, passage, start: 0, end: passage.text.length };
  if (target.dataset.start === undefined) return;
  const start = Number(target.dataset.start);
  return { whole, passage, start, end: start + target.innerText.length };
}

function Reader({
  book,
  item,
  home,
}: {
  book: Book;
  item: Item;
  home: () => void;
}) {
  const [list, setList] = useState<ReturnType<typeof atWord>>();
  const rows = useRef<ReturnType<typeof outline>>([]);
  const [chapter, setChapter] = useState<string>();
  useLayoutEffect(() => {
    if (!list) return;
    const sheet = dialog.current!;
    sheet.showModal();
    sheet.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [list]);
  const isSample = item.id === sample.id;
  const anchor = useRef(item.word);
  const [failed, setFailed] = useState(false);
  function save(word: number) {
    anchor.current = word;
    const location = atWord(rows.current, word);
    const row = location.rows[location.current];
    setChapter(
      row &&
        (book.contents?.length || book.passages[row.block]?.heading) &&
        row.label !== book.title
        ? row.label
        : undefined,
    );
    mark(item, word).catch(() => setFailed(true));
  }
  const frame = useRef<HTMLDivElement>(null),
    flow = useRef<HTMLElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState(0),
    [count, setCount] = useState(1),
    [selection, select] = useState<Hit>();
  const previous = useRef<{ target: EventTarget; time: number } | null>(null);
  const active = useRef<{
    id: number;
    x: number;
    y: number;
    timer: number;
    moved: boolean;
    held: boolean;
  } | null>(null);
  const drag = useRef(0);
  function cancel() {
    clearTimeout(active.current?.timer);
    active.current = null;
    previous.current = null;
  }
  // Use one whole-pixel column pitch for layout, movement and word lookup.
  // Rounding the width only during lookup can move the anchor a page away.
  const stride = useRef(0);
  const gap = 16;
  function showPage(destination: number) {
    flow.current!.style.transform =
      "translateX(" + -destination * stride.current + "px)";
    setPage(destination);
  }
  function position(word: number) {
    const root = flow.current!;
    const width = Math.floor(frame.current!.getBoundingClientRect().width);
    if (!width) return;
    root.style.width = width + "px";
    stride.current = width + gap;
    const pages = Math.max(
      1,
      Math.round((root.scrollWidth + gap) / stride.current),
    );
    const target = root.querySelectorAll<HTMLElement>("[data-start]")[word];
    const offset = target
      ? target.getBoundingClientRect().left - root.getBoundingClientRect().left
      : 0;
    setCount(pages);
    showPage(
      Math.max(
        0,
        Math.min(Math.floor((offset + 0.5) / stride.current), pages - 1),
      ),
    );
  }
  function jump(word: number) {
    save(word);
    position(word);
    dialog.current!.close();
  }
  useLayoutEffect(() => {
    const box = frame.current!;
    rows.current = outline(book, flow.current!);
    save(item.word);
    const observer = new ResizeObserver(() => position(anchor.current));
    position(anchor.current);
    observer.observe(box);
    function multi(e: globalThis.PointerEvent) {
      if (!e.isPrimary) cancel();
    }
    window.addEventListener("pointerdown", multi, true);
    return () => {
      observer.disconnect();
      cancel();
      window.removeEventListener("pointerdown", multi, true);
    };
  }, []);
  useLayoutEffect(() => {
    if (!selection) return;
    const block =
      flow.current!.children[book.passages.indexOf(selection.passage)];
    const chosen = selection.whole
      ? block
      : block.querySelector('[data-start="' + selection.start + '"]');
    chosen?.classList.add("selected");
    if (dialog.current!.open)
      dialog.current!.querySelector<HTMLButtonElement>(".close")?.focus();
    else dialog.current!.showModal();
    return () => chosen?.classList.remove("selected");
  }, [selection]);
  function down(e: PointerEvent) {
    if (
      !e.isPrimary ||
      e.button !== 0 ||
      e.clientX < 20 ||
      e.clientX > innerWidth - 20
    )
      return;
    const target = e.target as HTMLElement;
    const paragraph = hit(target, book, true);
    e.currentTarget.setPointerCapture(e.pointerId);
    active.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      moved: false,
      held: false,
      timer: window.setTimeout(() => {
        if (active.current && paragraph) {
          active.current.held = true;
          previous.current = null;
          select(paragraph);
        }
      }, 550),
    };
  }
  function move(e: PointerEvent) {
    const a = active.current;
    if (
      a &&
      a.id === e.pointerId &&
      Math.hypot(e.clientX - a.x, e.clientY - a.y) > 9
    ) {
      a.moved = true;
      clearTimeout(a.timer);
      previous.current = null;
    }
  }
  function up(e: PointerEvent) {
    const a = active.current;
    if (!a || e.pointerId !== a.id) return;
    move(e);
    active.current = null;
    clearTimeout(a.timer);
    if (a.held) {
      e.preventDefault();
      return;
    }
    const dx = e.clientX - a.x;
    if (a.moved) {
      if (Math.abs(dx) > Math.max(45, 1.5 * Math.abs(e.clientY - a.y)))
        turn(page - Math.sign(dx));
      return;
    }
    const target = document.elementFromPoint(
      e.clientX,
      e.clientY,
    ) as HTMLElement | null;
    const word = target && hit(target, book, false);
    if (
      word &&
      previous.current?.target === target &&
      e.timeStamp - previous.current.time < 330
    ) {
      e.preventDefault();
      previous.current = null;
      select(word);
    } else previous.current = word ? { target, time: e.timeStamp } : null;
  }
  // Columns run left to right. Locate the first word without measuring every preceding page.
  function firstWord(destination: number) {
    const root = flow.current!;
    const nodes = root.querySelectorAll<HTMLElement>("[data-start]");
    const left =
      root.getBoundingClientRect().left + destination * stride.current;
    let low = 0,
      high = nodes.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (nodes[mid].getBoundingClientRect().left < left - 1) low = mid + 1;
      else high = mid;
    }
    return { index: low, node: nodes[low] };
  }
  function turn(next: number) {
    const destination = Math.max(0, Math.min(next, count - 1));
    if (destination === page) return;
    save(firstWord(destination).index);
    showPage(destination);
  }
  function inspect() {
    const { node } = firstWord(page);
    if (node) select(hit(node, book, true));
  }
  useLayoutEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        dialog.current?.open ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.defaultPrevented
      )
        return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        turn(page + (e.key === "ArrowRight" ? 1 : -1));
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [page, count]);
  function turnFromSheet(delta: number) {
    dialog.current?.close();
    turn(page + delta);
  }
  return (
    <>
      <header className="reader-head">
        <button aria-label="Lesy library" onClick={home}>
          <strong>Lesy</strong>
        </button>
        <div>
          <span>{book.title}</span>
          {chapter && <small>{chapter}</small>}
        </div>
        <button
          className="toc-button"
          aria-label="Table of contents"
          aria-haspopup="dialog"
          onClick={() => {
            cancel();
            setList(atWord(rows.current, anchor.current));
          }}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5" />
          </svg>
        </button>
      </header>
      {failed && (
        <aside role="alert">Couldn’t save your place on this device.</aside>
      )}
      <div ref={frame} className="frame">
        <article
          lang="de"
          tabIndex={-1}
          ref={flow}
          style={{ columnGap: gap }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerCancel={cancel}
          onPointerUp={up}
          onContextMenu={(e) => e.preventDefault()}
        >
          <Text book={book} />
        </article>
      </div>
      <footer>
        <small aria-live="polite">
          {page + 1} / {count}
        </small>
      </footer>
      <dialog
        aria-label={list ? "Table of contents" : "Reading companion"}
        className={
          list ? "toc-sheet" : selection?.whole ? "paragraph-sheet" : ""
        }
        ref={dialog}
        onClose={() => {
          if (dialog.current?.open) return;
          setList(undefined);
          select(undefined);
          flow.current?.focus({ preventScroll: true });
        }}
        onPointerDown={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div>
          <div
            className="handle"
            onPointerDown={(e) => {
              drag.current = e.clientY;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerUp={(e) => {
              if (e.clientY - drag.current > 45) dialog.current?.close();
            }}
          />
          <header>
            {list
              ? "Contents"
              : isSample
                ? selection?.whole
                  ? "Paragraph · Sample"
                  : "Word · Sample"
                : "Your selection"}
            <button
              className="close"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 18 18"
                aria-hidden="true"
              >
                <path
                  d="M4 4L14 14M14 4L4 14"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="2"
                />
              </svg>
            </button>
          </header>
          {list && (
            <>
              <div
                className="reading-controls"
                role="group"
                aria-label="Reading controls"
              >
                <button
                  aria-label="Previous page"
                  disabled={!page}
                  onClick={() => turnFromSheet(-1)}
                >
                  ←
                </button>
                <button
                  onClick={() => {
                    setList(undefined);
                    inspect();
                  }}
                >
                  Paragraph help
                </button>
                <button
                  aria-label="Next page"
                  disabled={page === count - 1}
                  onClick={() => turnFromSheet(1)}
                >
                  →
                </button>
              </div>
              <small className="toc-source">
                {book.contents?.length ? "From EPUB" : "Auto-generated"} ·{" "}
                {list.rows.length}{" "}
                {list.rows.length === 1 ? "entry" : "entries"}
              </small>
              <Contents list={list} jump={jump} />
            </>
          )}
          {selection && !isSample && (
            <Imported
              key={[
                selection.passage.spine,
                selection.passage.paragraph,
                selection.whole,
                selection.start,
                selection.end,
              ].join(":")}
              selection={selection}
            />
          )}
          {selection && isSample && (
            <Companion
              index={book.passages.indexOf(selection.passage)}
              whole={selection.whole}
              text={selection.passage.text.slice(
                selection.start,
                selection.end,
              )}
            />
          )}
        </div>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
