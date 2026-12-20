import { useEffect, useRef, useState } from "react";
import { BookError, type Book } from "./reader";
import { add, read, removeImport, sample, shelf, type Item } from "./library";

export function Home({
  open,
}: {
  open: (record: { item: Item; book: Book }) => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [rich, setRich] = useState(false);
  const [busy, setBusy] = useState(false);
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
        setItems([sample]);
        setError("Local storage is unavailable. You can still try the sample.");
      });
  }, []);
  async function choose(source: File | Item) {
    setBusy(true);
    setError("");
    try {
      open(
        source instanceof File
          ? await add(source, rich)
          : { item: source, book: await read(source) },
      );
    } catch (e) {
      setError(
        e instanceof BookError
          ? e.message
          : e instanceof DOMException
            ? "Could not save this book. Check available browser storage."
            : "Could not read this book. Choose a valid reflowable EPUB.",
      );
      setBusy(false);
    }
  }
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
            if (file) void choose(file);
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
      {error && <aside role="alert">{error}</aside>}
      {busy && <div role="status">Opening book…</div>}
      {items.map((item) => {
        const builtIn = item.id === sample.id;
        return (
          <div className="shelf-row" key={item.id}>
            <button
              className="volume"
              disabled={busy}
              onClick={() => choose(item)}
            >
              <span
                aria-hidden="true"
                className={"cover " + (builtIn ? "light" : "")}
              >
                {builtIn ? "" : Array.from(item.title)[0]}
              </span>
              <span>
                <small>{builtIn ? "German sample" : "Imported EPUB"}</small>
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
      <label className="experiment">
        <input
          type="checkbox"
          checked={rich}
          onChange={(e) => setRich(e.target.checked)}
        />{" "}
        Try Foliate for this import (experimental)
      </label>
      <p className="privacy">
        Import a DRM-free EPUB from Files. Books and reading positions stay in
        this browser.
      </p>
    </main>
  );
}
