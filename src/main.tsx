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
      <header className="reader-head">
        <button aria-label="Lesy library" onClick={() => open(undefined)}>
          <strong>Lesy</strong>
        </button>
        <div>{current.book.title}</div>
      </header>
      <Reader {...current} />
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

function Reader({ book, item }: { book: Book; item: Item }) {
  const isSample = item.id === sample.id;
  const anchor = useRef(item.word);
  const [failed, setFailed] = useState(false);
  function save(word: number) {
    anchor.current = word;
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
  useLayoutEffect(() => {
    const box = frame.current!;
    save(item.word);
    const observer = new ResizeObserver(() => {
      if (!box.clientWidth) return;
      const root = flow.current!;
      const target =
        root.querySelectorAll<HTMLElement>("[data-start]")[anchor.current];
      const offset = target
        ? target.getBoundingClientRect().left -
          root.getBoundingClientRect().left
        : 0;
      const pages = Math.max(
        1,
        Math.round(flow.current!.scrollWidth / box.clientWidth),
      );
      setCount(pages);
      setPage(
        Math.max(
          0,
          Math.min(Math.floor((offset + 0.5) / box.clientWidth), pages - 1),
        ),
      );
    });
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
    dialog.current!.showModal();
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
      root.getBoundingClientRect().left + destination * root.clientWidth;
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
    setPage(destination);
  }
  function inspect() {
    const { node } = firstWord(page);
    if (node) select(hit(node, book, true));
  }
  return (
    <>
      {failed && (
        <aside role="alert">Couldn’t save your place on this device.</aside>
      )}
      <div ref={frame} className="frame">
        <article
          lang="de"
          tabIndex={-1}
          ref={flow}
          style={{ transform: "translateX(" + -100 * page + "%)" }}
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
        <button
          aria-label="Previous page"
          disabled={!page}
          onClick={() => turn(page - 1)}
        >
          ←
        </button>
        <button onClick={inspect}>Paragraph</button>
        <small aria-live="polite">
          {page + 1} / {count}
        </small>
        <button
          aria-label="Next page"
          disabled={page === count - 1}
          onClick={() => turn(page + 1)}
        >
          →
        </button>
      </footer>
      <dialog
        aria-label="Reading companion"
        className={selection?.whole ? "paragraph-sheet" : ""}
        ref={dialog}
        onClose={() => {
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
            {isSample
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
