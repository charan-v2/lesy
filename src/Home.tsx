import { useEffect, useRef, useState } from "react";
import { BookError } from "./reader";
import {
  add,
  read,
  sample,
  shelf,
  type Item,
  type ReadingSession,
} from "./library";

export function Home({ open }: { open: (record: ReadingSession) => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
          ? await add(source)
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
        <button disabled={busy} onClick={() => picker.current?.click()}>
          <span aria-hidden="true">＋ </span>Import EPUB
        </button>
      </header>
      <h1>Library</h1>
      {error && <aside role="alert">{error}</aside>}
      {busy && <div role="status">Opening book…</div>}
      {items.map((item) => {
        const builtIn = item.id === sample.id;
        return (
          <button
            className="volume"
            disabled={busy}
            key={item.id}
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
        );
      })}
      <p className="privacy">
        Import a DRM-free EPUB from Files. Books and reading positions stay in
        this browser.
      </p>
    </main>
  );
}
