/// <reference types="vite/client" />
import { configure, Tip } from "./account";
import { chapterStarts } from "./navigation";
import { printedContents, type PrintedLink } from "./printed";
import { Contents, outline, atWord, wordIndex } from "./Contents";
import { SelectionHelp } from "./SelectionHelp";
import { Home } from "./Home";
import { mark, isBuiltIn, progress, type Item } from "./library";
import { sentenceRanges } from "./sentenceHelp";

import { createRoot } from "react-dom/client";
import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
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

// Keep original word spans and offsets inside printed links.
function prose(
  text: string,
  links: PrintedLink[] = [],
  selected?: { start: number; end: number },
) {
  const output: ReactNode[] = [];
  let part: ReactNode[] = [];
  let i = 0;
  function content(segment: string, index: number, word: boolean) {
    const end = index + segment.length;
    const before = selected
      ? Math.max(0, Math.min(segment.length, selected.start - index))
      : segment.length;
    const after = selected
      ? Math.max(0, Math.min(segment.length, selected.end - index))
      : segment.length;
    const pieces: ReactNode[] = [];
    if (before > 0) pieces.push(segment.slice(0, before));
    if (after > before)
      pieces.push(
        <span className="selected" key={"selected" + index}>
          {segment.slice(before, after)}
        </span>,
      );
    if (after < segment.length) pieces.push(segment.slice(after));
    const children = !!selected && selected.start < end && selected.end > index
      ? pieces
      : segment;
    return word ? (
      <span key={index} data-start={index}>
        {children}
      </span>
    ) : (
      children
    );
  }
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
    const list = links[i] && index >= links[i].start ? part : output;
    list.push(content(segment, index, !!isWordLike));
  }
  if (part.length) finish();
  return output;
}

const Text = memo(
  ({
    book,
    selection,
  }: {
    book: Book;
    selection?: { passage: Passage; start: number; end: number; whole: boolean };
  }) => {
  const starts = chapterStarts(book);
  const printed = book.printed ?? printedContents(book);
  for (const i of printed.starts) if (i > 0) starts.add(i);
  return (
    <>
      {book.passages.map(({ heading, text }, i) => {
        const Tag = heading ? "h2" : "p";
        return (
          <Tag
            className={starts.has(i) ? "chapter-start" : undefined}
            key={i}
            data-index={i}
            id={"passage-" + i}
          >
            <span className="prose">
              {prose(
                text,
                printed.links[i],
                selection?.whole && selection.passage === book.passages[i]
                  ? selection
                  : undefined,
              )}
            </span>
          </Tag>
        );
      })}
    </>
  );
  },
);

type Hit = {
  whole: boolean;
  passage: Passage;
  start: number;
  end: number;
  sentence: { start: number; end: number };
  explicitWords?: string[];
};
function hit(
  target: HTMLElement,
  book: Book,
  whole: boolean,
  pointOffset?: number,
) {
  const block = target.closest<HTMLElement>("[data-index]");
  if (!block) return;
  const passage = book.passages[Number(block.dataset.index)];
  const word = target.closest<HTMLElement>("[data-start]");
  const wordStart =
    word?.dataset.start !== undefined
      ? Number(word.dataset.start)
      : (pointOffset ?? 0);
  const ranges = sentenceRanges(passage.text);
  const sentence =
    ranges.find(
      (range) =>
        wordStart >= range.start &&
        wordStart + (word?.innerText.length ?? 0) <= range.end,
    ) ?? ranges[0];
  if (!sentence) return;
  if (whole)
    return {
      whole,
      passage,
      start: sentence.start,
      end: sentence.end,
      sentence,
      explicitWords: [],
    };
  if (!word || word.dataset.start === undefined) return;
  const start = Number(word.dataset.start);
  return {
    whole,
    passage,
    start,
    end: start + word.innerText.length,
    sentence,
    explicitWords: [],
  };
}
function offsetAtPoint(target: HTMLElement, x: number, y: number) {
  const prose = target.closest(".prose");
  const caret = document.caretRangeFromPoint?.(x, y);
  if (!prose || !caret || !prose.contains(caret.startContainer)) return 0;
  const range = document.createRange();
  range.selectNodeContents(prose);
  range.setEnd(caret.startContainer, caret.startOffset);
  return range.toString().length;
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
  const isSample = isBuiltIn(item.id);
  const anchor = useRef(item.word);
  const [failed, setFailed] = useState(false);
  const wordNodes = useRef<NodeListOf<HTMLElement>>(null);
  function save(word: number, last: boolean) {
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
    mark(item, word, progress(word, wordNodes.current!.length, last)).catch(
      () => setFailed(true),
    );
  }
  const frame = useRef<HTMLDivElement>(null),
    flow = useRef<HTMLElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState(0),
    [count, setCount] = useState(1),
    [selection, select] = useState<Hit>();
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const tappedWords = useRef(new Map<string, Set<string>>());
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
  const drag = useRef<number | null>(null);
  const suppressHandleClick = useRef(false);
  function withExplicitWords(hit: Hit, includeWord = false): Hit {
    const key = JSON.stringify([
      item.id,
      hit.passage.spine,
      hit.passage.paragraph,
      hit.sentence.start,
      hit.sentence.end,
    ]);
    const words = tappedWords.current.get(key) ?? new Set<string>();
    if (includeWord && !hit.whole)
      words.add(hit.passage.text.slice(hit.start, hit.end));
    if (includeWord) tappedWords.current.set(key, words);
    return { ...hit, explicitWords: Array.from(words) };
  }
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
    const root = flow.current!;
    const width = Math.floor(frame.current!.getBoundingClientRect().width);
    if (!width) return false;
    root.style.width = width + "px";
    stride.current = width + gap;
    const pages = Math.max(
      1,
      Math.round((root.scrollWidth + gap) / stride.current),
    );
    const target = wordNodes.current![word];
    const offset = target
      ? target.getBoundingClientRect().left - root.getBoundingClientRect().left
      : 0;
    setCount(pages);
    const destination = Math.max(
      0,
      Math.min(Math.floor((offset + 0.5) / stride.current), pages - 1),
    );
    showPage(destination);
    return destination === pages - 1;
  }
  function jump(word: number) {
    save(word, position(word));
    if (contentsView.current?.open) {
      jumped.current = true;
      contentsView.current.close();
    } else flow.current?.focus({ preventScroll: true });
  }
  function follow(link: HTMLAnchorElement) {
    cancel();
    const nodes = wordNodes.current!;
    const word = wordIndex(nodes, {
      block: Number(link.dataset.block),
      offset: Number(link.dataset.offset),
    });
    if (word < nodes.length) jump(word);
  }
  useLayoutEffect(() => {
    const box = frame.current!;
    rows.current = outline(book, flow.current!);
    wordNodes.current =
      flow.current!.querySelectorAll<HTMLElement>("[data-start]");
    const last = position(item.word);
    save(item.word, last || item.percent === 100);
    const observer = new ResizeObserver(() => position(anchor.current));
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
      ? null
      : block.querySelector('[data-start="' + selection.start + '"]');
    chosen?.classList.add("selected");
    dialog.current!.showModal();
    dialog.current!.querySelector<HTMLButtonElement>(".close")?.focus({ preventScroll: true });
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
    const link = target.closest<HTMLAnchorElement>(".printed-link");
    const paragraph =
      !link &&
      target.closest(".prose") &&
      hit(target, book, true, offsetAtPoint(target, e.clientX, e.clientY));
    e.currentTarget.setPointerCapture(e.pointerId);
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
          if (paragraph) select(withExplicitWords(paragraph));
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
      e.preventDefault();
      if (Math.abs(dx) > Math.max(45, 1.5 * Math.abs(e.clientY - a.y)))
        turn(page - Math.sign(dx));
      return;
    }
    const target = document.elementFromPoint(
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
      select(withExplicitWords(word, true));
    } else previous.current = word ? { target, time: e.timeStamp } : null;
  }
  // Columns run left to right. Locate the first word without measuring every preceding page.
  function firstWord(destination: number) {
    const root = flow.current!;
    const nodes = wordNodes.current!;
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
    save(firstWord(destination).index, destination === count - 1);
    showPage(destination);
  }
  function inspect() {
    const { node } = firstWord(page);
    const selected = node && hit(node, book, true);
    if (selected) select(withExplicitWords(selected));
  }
  useLayoutEffect(() => {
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
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [page, count]);
  function turnFromButton(delta: number) {
    flow.current?.focus({ preventScroll: true });
    turn(page + delta);
  }
  return (
    <>
      <header className="reader-head">
        <button aria-label="Lesy library" onClick={home}>
          <strong>Lesy</strong>
        </button>
        <div className="running-title">
          <span id="running-title">{book.title}</span>
          {chapter && <small id="running-chapter">{chapter}</small>}
        </div>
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
      <Tip />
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
        <div ref={frame} className="frame">
          <article
            lang="de"
            tabIndex={-1}
            ref={flow}
            style={{ columnGap: gap }}
          >
            <Text book={book} selection={selection} />
          </article>
        </div>
      </div>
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
        onFocus={(event) => {
          if (event.currentTarget.contains(event.relatedTarget)) return;
          const { nodes, index } = firstWord(page);
          const end = firstWord(page + 1).index;
          setPageWords(Array.prototype.slice.call(nodes, index, end));
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") flow.current?.focus({ preventScroll: true });
        }}
        className="selection-controls"
        role="group"
        aria-label="Reading controls"
      >
        <button onClick={inspect}>Sentence help</button>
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
              const selected = hit(node, book, false);
              if (selected) select(withExplicitWords(selected, true));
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
            const target = jumped.current ? flow : tocButton;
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
        className={[
          selection?.whole ? "paragraph-sheet" : "",
          sheetExpanded ? "sheet-expanded" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        ref={dialog}
        onClose={() => {
          if (dialog.current?.open) return;
          setSheetExpanded(false);
          drag.current = null;
          select(undefined);
          flow.current?.focus({ preventScroll: true });
        }}
        onPointerDown={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div>
          <button
            type="button"
            className="handle"
            aria-label={sheetExpanded ? "Collapse sheet" : "Expand sheet"}
            aria-expanded={sheetExpanded}
            onPointerDown={(e) => {
              suppressHandleClick.current = false;
              drag.current = e.clientY;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerUp={(e) => {
              if (drag.current === null) return;
              const distance = e.clientY - drag.current;
              drag.current = null;
              if (distance < -45) {
                suppressHandleClick.current = true;
                setSheetExpanded(true);
              } else if (distance > 45) {
                suppressHandleClick.current = true;
                if (sheetExpanded) setSheetExpanded(false);
                else dialog.current?.close();
              }
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
            onClick={(e) => {
              if (suppressHandleClick.current && e.detail > 0) {
                suppressHandleClick.current = false;
                return;
              }
              suppressHandleClick.current = false;
              setSheetExpanded((expanded) => !expanded);
            }}
          />
          <header>
            {isSample
              ? selection?.whole
                ? "Sentence · Sample"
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
          {selection && (
            <SelectionHelp
              bookId={item.id}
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
        </div>
      </dialog>
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
const params = new URLSearchParams(location.search);
if (params.get("operator") === "quality-v4") {
  void Promise.all([configure(true), import("./Qa")]).then(([, { Qa }]) =>
    root.render(<Qa />),
  );
} else if (params.get("operator") === "1") {
  const code = params.get("code");
  history.replaceState(null, "", "/");
  void import("./Operator").then(({ Operator }) =>
    root.render(
      <Operator
        final={params.get("model") === "1"}
        code={code}
        recovery={params.get("recovery") === "1"}
      />,
    ),
  );
} else {
  void configure();
  root.render(<App />);
}
