import { createPortal } from "react-dom";
import { paginate } from "./foliate";
import type { Format } from "./folioLayout";
import { chapterStarts } from "./navigation";
import { printedContents, type PrintedLink } from "./printed";
import { Contents, outline, atWord, wordIndex } from "./Contents";
import { Imported } from "./Imported";
import { Home } from "./Home";
import { mark, sample, type Item } from "./library";
import { Companion } from "./Companion";
import { createRoot } from "react-dom/client";
import {
  memo,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointer,
  type ReactNode,
} from "react";
import { words, type Book, type Passage } from "./reader";
import "./style.css";

type Gesture = ReactPointer | PointerEvent;
function App() {
  const [current, open] = useState<{ item: Item; book: Book }>();
  if (!current) return <Home open={open} />;
  return (
    <main>
      <Reader
        key={current.book.layout ? "foliate" : "plain"}
        {...current}
        fallback={(word) =>
          open({
            item: { ...current.item, word, textOnly: true },
            book: { ...current.book, layout: undefined },
          })
        }
        home={() => open(undefined)}
      />
    </main>
  );
}

// Keep the original word spans and offsets, including across inline emphasis.
function prose(text: string, links: PrintedLink[] = [], format?: Format) {
  const output: ReactNode[] = [];
  let part: ReactNode[] = [];
  let i = 0,
    run = 0;
  const emphasis = format?.emphasis ?? [];
  function finish() {
    const link = links[i++];
    if (part.length) {
      output.push(
        <a
          key={"link" + i}
          className="printed-link"
          href={"#passage-" + link.target.block}
          data-block={link.target.block}
          data-offset={link.target.offset}
          draggable={false}
        >
          {part}
        </a>,
      );
      part = [];
    }
  }
  for (const { segment, index, isWordLike } of words(text)) {
    while (links[i] && index >= links[i].end) finish();
    while (emphasis[run] && index >= emphasis[run][1]) run++;
    const list = links[i] && index >= links[i].start ? part : output;
    list.push(
      isWordLike ? (
        <span
          key={index}
          data-start={index}
          style={
            emphasis[run] && index >= emphasis[run][0]
              ? { fontStyle: "italic" }
              : undefined
          }
        >
          {segment}
        </span>
      ) : (
        segment
      ),
    );
  }
  if (part.length) finish();
  return output;
}

const Text = memo(({ book }: { book: Book }) => {
  const starts = chapterStarts(book);
  const printed = book.printed ?? printedContents(book);
  for (const i of printed.starts) if (i > 0) starts.add(i);
  return (
    <>
      {book.passages.map(({ heading, text }, i) => {
        const format = book.layout?.[i];
        const Tag = heading ? "h2" : "p";
        return (
          <Tag
            style={format?.center ? { textAlign: "center" } : undefined}
            className={
              starts.has(i) || (i > 0 && format?.before)
                ? "chapter-start"
                : undefined
            }
            key={i}
            data-index={i}
            id={"passage-" + i}
          >
            {format?.image && <img data-image={i} alt={format.image.alt} />}
            <span className="prose">
              {prose(text, printed.links[i], format)}
            </span>
          </Tag>
        );
      })}
    </>
  );
});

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
  fallback,
}: {
  book: Book;
  item: Item;
  home: () => void;
  fallback: (word: number) => void;
}) {
  const [publication] = useState(() =>
    book.layout ? document.createElement("article") : null,
  );
  const engine = useRef<ReturnType<typeof paginate> | null>(null);
  const contentsView = useRef<HTMLDialogElement>(null);
  const jumped = useRef(false);
  const tocButton = useRef<HTMLButtonElement>(null);
  const [pageWords, setPageWords] = useState<HTMLElement[]>([]);
  const wordChoice = useRef<HTMLSelectElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<ReturnType<typeof atWord>>();
  const rows = useRef<ReturnType<typeof outline>>([]);
  const [chapter, setChapter] = useState<string>();
  useLayoutEffect(() => {
    if (!list) return;
    const sheet = contentsView.current!;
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
    flow = useRef<HTMLElement>(publication),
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
    link: HTMLAnchorElement | null;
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
    controls.current?.hidePopover?.();
    flow.current!.style.transform =
      "translateX(" + -destination * stride.current + "px)";
    const bounds = frame.current!.getBoundingClientRect();
    for (const link of flow.current!.querySelectorAll<HTMLElement>(
      ".printed-link",
    )) {
      const rect = link.getBoundingClientRect();
      link.inert = rect.right <= bounds.left || rect.left >= bounds.right;
    }
    setPage(destination);
  }
  function position(word: number) {
    if (engine.current) {
      engine.current.jump(word);
      return;
    }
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
    if (contentsView.current?.open) {
      jumped.current = true;
      contentsView.current.close();
    } else (publication ? frame : flow).current?.focus({ preventScroll: true });
  }
  function follow(link: HTMLAnchorElement) {
    cancel();
    const nodes = flow.current!.querySelectorAll<HTMLElement>("[data-start]");
    const word = wordIndex(nodes, {
      block: Number(link.dataset.block),
      offset: Number(link.dataset.offset),
    });
    if (word < nodes.length) jump(word);
  }
  const onDown = useEffectEvent(down),
    onMove = useEffectEvent(move),
    onUp = useEffectEvent(up),
    onKey = useEffectEvent(key);
  useLayoutEffect(() => {
    const box = frame.current!;
    rows.current = outline(book, flow.current!);
    save(item.word);
    if (publication && book.layout) {
      engine.current = paginate(box, publication, book.layout, item.word, {
        down: onDown,
        move: onMove,
        up: onUp,
        key: onKey,
        cancel,
        follow,
        fallback: () => fallback(anchor.current),
        relocate(page, count, size, turned) {
          stride.current = size;
          setPage(page);
          setCount(count);
          if (turned) save(firstWord(page).index);
        },
      });
      return () => {
        cancel();
        engine.current?.destroy();
        engine.current = null;
      };
    }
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
    dialog.current!.showModal();
    return () => chosen?.classList.remove("selected");
  }, [selection]);
  function down(e: Gesture) {
    const owner = (e.target as HTMLElement).ownerDocument;
    const x =
      e.clientX +
      (owner.defaultView?.frameElement?.getBoundingClientRect().left ?? 0);
    if (!e.isPrimary || e.button !== 0 || x < 20 || x > innerWidth - 20) return;
    const target = e.target as HTMLElement;
    const link = target.closest<HTMLAnchorElement>(".printed-link");
    const paragraph =
      !link && target.closest(".prose") && hit(target, book, true);
    (owner === document
      ? (e.currentTarget as Element)
      : owner.documentElement
    ).setPointerCapture(e.pointerId);
    active.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      moved: false,
      held: false,
      link,
      timer: window.setTimeout(() => {
        if (active.current && (paragraph || link)) {
          active.current.held = true;
          previous.current = null;
          if (paragraph) select(paragraph);
        }
      }, 550),
    };
  }
  function move(e: Gesture) {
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
  function up(e: Gesture) {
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
      e.preventDefault();
      if (Math.abs(dx) > Math.max(45, 1.5 * Math.abs(e.clientY - a.y)))
        turn(page - Math.sign(dx));
      return;
    }
    const target = (e.target as HTMLElement).ownerDocument.elementFromPoint(
      e.clientX,
      e.clientY,
    ) as HTMLElement | null;
    if (a.link) {
      e.preventDefault();
      if (target && a.link.contains(target)) follow(a.link);
      return;
    }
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
    return { index: low, node: nodes[low], nodes };
  }
  function turn(next: number) {
    const destination = Math.max(0, Math.min(next, count - 1));
    cancel();
    if (destination === page) return;
    if (engine.current) {
      engine.current.turn(destination - page);
      return;
    }
    save(firstWord(destination).index);
    showPage(destination);
  }
  function inspect() {
    const { node } = firstWord(page);
    if (node) select(hit(node, book, true));
  }
  function key(e: KeyboardEvent) {
    if (
      dialog.current?.open ||
      contentsView.current?.open ||
      controls.current?.contains(e.target as Node) ||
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
  useLayoutEffect(() => {
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [page, count]);
  function turnFromButton(delta: number) {
    (publication ? frame : flow).current?.focus({ preventScroll: true });
    turn(page + delta);
  }
  return (
    <>
      <header className="reader-head">
        <button aria-label="Lesy library" onClick={home}>
          <strong>Lesy</strong>
        </button>
        <button
          className="running-title"
          popoverTarget="reading-controls"
          aria-label="Reading controls"
          aria-describedby={
            chapter ? "running-title running-chapter" : "running-title"
          }
        >
          <span id="running-title">{book.title}</span>
          {chapter && <small id="running-chapter">{chapter}</small>}
        </button>
        <button
          ref={tocButton}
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
      <div
        className="reading-surface"
        onClick={(e) => {
          const link = (e.target as HTMLElement).closest<HTMLAnchorElement>(
            ".printed-link",
          );
          if (link) {
            e.preventDefault();
            // Captured pointer gestures are handled in up(). Keyboard and
            // assistive technology activate the native link through click.
            if (e.detail === 0) follow(link);
          }
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerCancel={cancel}
        onPointerUp={up}
        onLostPointerCapture={(e) => {
          if (active.current?.id === e.pointerId) cancel();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          ref={frame}
          className="frame"
          tabIndex={publication ? -1 : undefined}
        >
          {!publication && (
            <article
              lang="de"
              tabIndex={-1}
              ref={flow}
              style={{ columnGap: gap }}
            >
              <Text book={book} />
            </article>
          )}
        </div>
      </div>
      {publication && createPortal(<Text book={book} />, publication)}
      <footer>
        <button
          aria-label="Previous page"
          disabled={!page}
          onClick={() => turnFromButton(-1)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <small aria-live="polite">
          {page + 1} / {count}
        </small>
        <button
          aria-label="Next page"
          disabled={page === count - 1}
          onClick={() => turnFromButton(1)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </footer>
      <div
        ref={controls}
        id="reading-controls"
        popover="auto"
        onBeforeToggle={(event) => {
          if (event.newState === "closed") {
            setPageWords([]);
            return;
          }
          const { nodes, index } = firstWord(page);
          const end = firstWord(page + 1).index;
          setPageWords(Array.prototype.slice.call(nodes, index, end));
        }}
        className="reading-controls"
        role="group"
        aria-label="Reading controls"
      >
        <button
          onClick={() => {
            controls.current?.hidePopover?.();
            inspect();
          }}
        >
          Paragraph help
        </button>
        {publication && (
          <button onClick={() => fallback(anchor.current)}>
            Use text reader
          </button>
        )}
        <div className="word-choice">
          <select ref={wordChoice} aria-label="Word on this page" lang="de">
            {pageWords.map((node, i) => (
              <option key={i} value={i}>
                {i + 1}. {node.textContent}
              </option>
            ))}
          </select>
          <button
            disabled={!pageWords.length}
            onClick={() => {
              const node = pageWords[wordChoice.current!.selectedIndex];
              if (!node) return;
              controls.current?.hidePopover?.();
              select(hit(node, book, false));
            }}
          >
            Word help
          </button>
        </div>
      </div>
      {list && (
        <dialog
          ref={contentsView}
          className="contents-page"
          aria-label="Table of contents"
          onClose={() => {
            setList(undefined);
            const target = jumped.current
              ? publication
                ? frame
                : flow
              : tocButton;
            jumped.current = false;
            target.current?.focus({ preventScroll: true });
          }}
        >
          <div>
            <header>
              <h1>Contents</h1>
              <button
                className="close"
                aria-label="Close"
                onClick={() => contentsView.current?.close()}
              >
                ×
              </button>
            </header>
            <div className="contents-title">{book.title}</div>
            <small className="toc-source">
              {book.contents?.length ? "From EPUB" : "Auto-generated"} ·{" "}
              {list.rows.length} {list.rows.length === 1 ? "entry" : "entries"}
            </small>
            <Contents list={list} jump={jump} />
          </div>
        </dialog>
      )}
      <dialog
        aria-label="Reading companion"
        className={selection?.whole ? "paragraph-sheet" : ""}
        ref={dialog}
        onClose={() => {
          if (dialog.current?.open) return;
          select(undefined);
          (publication ? frame : flow).current?.focus({ preventScroll: true });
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
