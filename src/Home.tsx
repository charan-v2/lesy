import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BookError, type Book } from "./reader";
import {
  add,
  read,
  removeImport,
  builtIns,
  grimm,
  isBuiltIn,
  shelf,
  type Item,
} from "./library";

import { Examples } from "./Examples";
import type { friendsConfig } from "../server/mode";
const friends: ReturnType<typeof friendsConfig> = import.meta.env.LESY_FRIENDS;
type Attempt = {
  source: File | Item | "practice";
  trigger: HTMLButtonElement;
  controller: AbortController;
  message?: string;
};

export function Home({
  open,
}: {
  open: (record: { item: Item; book: Book }) => void;
}) {
  const [examples, showExamples] = useState(false);
  const shortcut = useRef<HTMLButtonElement>(null);
  const returnFromExamples = useRef(false);
  useLayoutEffect(() => {
    if (!examples && returnFromExamples.current) {
      shortcut.current?.focus();
      returnFromExamples.current = false;
    }
  }, [examples]);
  const [items, setItems] = useState<Item[]>([]);
  const [attempt, setAttempt] = useState<Attempt>();
  const busy = !!attempt && !attempt.message;
  const restore = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!attempt && restore.current) {
      restore.current.focus();
      restore.current = null;
    }
  }, [attempt]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<Item>();
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState(false);
  const confirmation = useRef<HTMLDialogElement>(null);
  const importButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (pending) confirmation.current?.showModal();
  }, [pending]);
  async function confirmRemoval() {
    if (!pending || removing) return;
    setRemoving(true);
    setRemoveError(false);
    try {
      await removeImport(pending.id);
      setItems((list) => list.filter((item) => item.id !== pending.id));
      confirmation.current?.close();
      importButton.current?.focus({ preventScroll: true });
    } catch {
      setRemoveError(true);
    } finally {
      setRemoving(false);
    }
  }
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    shelf()
      .then(setItems)
      .catch(() => {
        setItems(builtIns);
        setError(
          "Local storage is unavailable. You can still read the samples.",
        );
      });
  }, []);
  function dismiss(current: Attempt) {
    current.controller.abort();
    restore.current = current.trigger;
    setAttempt(undefined);
  }
  async function choose(source: Attempt["source"], trigger: HTMLButtonElement) {
    const controller = new AbortController();
    const current = { source, trigger, controller };
    const { signal } = controller;
    setAttempt(current);
    setError("");
    try {
      let input = source;
      if (input === "practice") {
        const response = await fetch("/sample.epub", {
          signal,
          mode: "same-origin",
          redirect: "error",
        });
        if (!response.ok) throw Error();
        input = new File([await response.blob()], "sample.epub", {
          type: "application/epub+zip",
        });
      }
      const record =
        input instanceof File
          ? await add(input, signal)
          : { item: input, book: await read(input) };
      // A cancelled local read can settle after a different book has opened.
      if (!signal.aborted) open(record);
    } catch (e) {
      if (signal.aborted) return;
      const message = !(source instanceof File)
        ? "Couldn’t open this book. Try again or return to the library."
        : e instanceof BookError
          ? e.message
          : e instanceof DOMException
            ? "Could not save this book. Check available browser storage."
            : "Could not read this book. Choose a valid reflowable EPUB.";
      setAttempt({ ...current, message });
    }
  }
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!friends || location.origin !== friends.origin) return;
    if (now >= friends.end) {
      showExamples(false);
      return;
    }
    const next = now < friends.start ? friends.start : friends.end;
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(next - Date.now(), 86400000),
    );
    return () => clearTimeout(timer);
  }, [now]);
  const active =
    friends &&
    location.origin === friends.origin &&
    now >= friends.start &&
    now < friends.end;
  if (examples && active && friends)
    return (
      <Examples
        config={friends}
        leave={() => {
          returnFromExamples.current = true;
          showExamples(false);
        }}
      />
    );
  return (
    <main className="library">
      <header>
        <strong>Lesy</strong>
        <input
          hidden
          ref={picker}
          type="file"
          accept=".epub,application/epub+zip"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void choose(file, importButton.current!);
          }}
        />
        <button
          ref={importButton}
          disabled={busy}
          onClick={() => picker.current?.click()}
        >
          <span aria-hidden="true">＋ </span>Import EPUB
        </button>
      </header>
      <h1>Library</h1>
      {active && (
        <button
          className="practice beta"
          ref={shortcut}
          disabled={busy}
          onClick={() => showExamples(true)}
        >
          Try AI examples
        </button>
      )}
      {import.meta.env.LESY_STAGING && !active && (
        <button
          className="practice"
          disabled={busy}
          onClick={(e) => choose("practice", e.currentTarget)}
        >
          Try practice EPUB
        </button>
      )}
      {error && <aside role="alert">{error}</aside>}
      {attempt && (
        <div className="opening">
          {attempt.message ? (
            <>
              <aside role="alert">{attempt.message}</aside>
              <button onClick={() => choose(attempt.source, attempt.trigger)}>
                Retry
              </button>
              <button onClick={() => dismiss(attempt)}>Back to library</button>
            </>
          ) : (
            <>
              <div role="status" aria-label="Opening book">
                Opening book…
              </div>
              <button onClick={() => dismiss(attempt)}>Cancel</button>
            </>
          )}
        </div>
      )}
      {items.map((item) => {
        const builtIn = isBuiltIn(item.id);
        const classic = item.id === grimm.id;
        return (
          <div className="shelf-row" key={item.id}>
            <button
              className="volume"
              disabled={busy}
              onClick={(e) => choose(item, e.currentTarget)}
            >
              <span
                aria-hidden="true"
                className={
                  "cover " + (classic ? "grimm" : builtIn ? "light" : "")
                }
              >
                {classic ? (
                  <span>1857</span>
                ) : builtIn ? (
                  ""
                ) : (
                  Array.from(item.title)[0]
                )}
              </span>
              <span>
                <small>
                  {classic
                    ? "Brüder Grimm"
                    : builtIn
                      ? "German sample"
                      : "Imported EPUB"}
                </small>
                <strong>{item.title}</strong>
                <span className="action">
                  {item.opened ? "Continue reading" : "Start reading"} →
                </span>
              </span>
            </button>
            {!builtIn && (
              <button
                className="remove-import"
                aria-label={"Remove " + item.title}
                aria-haspopup="dialog"
                disabled={busy}
                onClick={() => {
                  setRemoveError(false);
                  setPending(item);
                }}
              >
                <svg
                  aria-hidden="true"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 6h18M9 6V3h6v3M5 6l1 14q0 1 1 1h10q1 0 1-1l1-14M10 10v7m4-7v7" />
                </svg>
              </button>
            )}
          </div>
        );
      })}
      <dialog
        ref={confirmation}
        className="remove-sheet"
        aria-labelledby="remove-title"
        aria-describedby="remove-description"
        onCancel={(e) => {
          if (removing) e.preventDefault();
        }}
        onClose={() => setPending(undefined)}
      >
        <div>
          <div className="content">
            <h2 id="remove-title">Remove “{pending?.title}”?</h2>
            <p id="remove-description">
              This removes only this browser’s saved copy and your reading
              progress. The original EPUB stays in Files.
            </p>
            {removeError && (
              <aside role="alert">
                Couldn’t remove this book. Your saved copy and progress are
                unchanged. Try again.
              </aside>
            )}
          </div>
          <div className="remove-actions">
            <button
              disabled={removing}
              onClick={() => confirmation.current?.close()}
            >
              Cancel
            </button>
            <button disabled={removing} onClick={confirmRemoval}>
              {removing ? "Removing…" : "Remove book"}
            </button>
          </div>
        </div>
      </dialog>
      <p className="privacy">
        Import a DRM-free EPUB from Files. Books and reading positions stay in
        this browser.
      </p>
    </main>
  );
}
