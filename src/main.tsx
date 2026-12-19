import { Companion } from "./Companion";
import { createRoot } from "react-dom/client";
import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { openBook, BookError, words, type Book, type Passage } from "./reader";
import "./style.css";

function App() {
  const [book, setBook] = useState<Book & { sample: boolean }>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function load(file?: File) {
    setBusy(true);
    setError("");
    try {
      const parsed = await openBook(
        file ?? (await (await fetch("/sample.epub")).blob()),
      );
      setBook({ ...parsed, sample: !file });
    } catch (e) {
      setError(
        e instanceof BookError
          ? e.message
          : "Could not read this book. Choose a valid reflowable EPUB.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main>
      <header>
        <strong>Lesy</strong>
        <input
          hidden
          id="file"
          type="file"
          accept=".epub,application/epub+zip"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) load(f);
            e.target.value = "";
          }}
        />
        <button
          disabled={busy}
          onClick={() => document.getElementById("file")!.click()}
        >
          Open EPUB
        </button>
      </header>
      {error && <aside role="alert">{error}</aside>}
      {book ? (
        <Reader book={book} key={bookId(book)} />
      ) : (
        <section>
          <small>GERMAN READER</small>
          <h1>Stay in the story.</h1>
          <p>Open a DRM-free EPUB on this device or try our short story.</p>
          <button disabled={busy} onClick={() => load()}>
            Read Das letzte Licht →
          </button>
          <p>
            Double-tap a word or hold a paragraph for sample notes. Imported
            books are reading only. Swipe to turn pages.
          </p>
        </section>
      )}
    </main>
  );
}
// Scope locations to an import, even for books sharing a title.
const ids = new WeakMap<Book, number>();
let next = 0;
function bookId(book: Book) {
  if (!ids.has(book)) ids.set(book, ++next);
  return ids.get(book)!;
}

const Text = memo(({ book }: { book: Book }) => (
  <>
    {book.passages.map(({ heading, text }, i) => {
      const Tag = heading ? "h2" : "p";
      return (
        <Tag key={i} data-index={i}>
          {words(text).map(({ segment, index, isWordLike }) =>
            isWordLike ? (
              <span key={index} data-start={index}>
                {segment}
              </span>
            ) : (
              segment
            ),
          )}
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

function Reader({ book }: { book: Book & { sample: boolean } }) {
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
    const observer = new ResizeObserver(() => {
      const pages = Math.max(
        1,
        Math.round(flow.current!.scrollWidth / box.clientWidth),
      );
      setCount(pages);
      setPage((p) => Math.min(p, pages - 1));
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
    if (selection) dialog.current!.showModal();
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
        setPage((p) => Math.max(0, Math.min(count - 1, p - Math.sign(dx))));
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
  function inspect() {
    const bounds = frame.current!.getBoundingClientRect();
    const visible = Array.from(flow.current!.querySelectorAll("span")).find(
      (s) => {
        const r = s.getBoundingClientRect();
        return r.left >= bounds.left - 1 && r.left < bounds.right;
      },
    );
    if (visible) select(hit(visible, book, true));
  }
  return (
    <>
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
          onClick={() => setPage(page - 1)}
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
          onClick={() => setPage(page + 1)}
        >
          →
        </button>
      </footer>
      <dialog
        aria-label="Reading companion"
        className={book.sample && selection?.whole ? "paragraph-sheet" : ""}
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
            {book.sample
              ? selection?.whole
                ? "Paragraph"
                : "Word"
              : "Your selection"}
            <button onClick={() => dialog.current?.close()}>Close</button>
          </header>
          {selection && (
            <Companion
              index={
                book.sample ? book.passages.indexOf(selection.passage) : -1
              }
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
