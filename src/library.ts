import { openDB, type DBSchema } from "idb";
import { openBook, type Book } from "./reader";

export type Item = { id: string; title: string; word: number; opened: number };
export const sample: Item = {
  id: "sample",
  title: "Das letzte Licht",
  word: 0,
  opened: 0,
};

interface Library extends DBSchema {
  items: { key: string; value: Item };
  books: { key: string; value: Book };
}

function connect() {
  return openDB<Library>("lesy", 1, {
    upgrade(db) {
      db.createObjectStore("items", { keyPath: "id" });
      db.createObjectStore("books");
    },
  });
}
let connection: ReturnType<typeof connect> | undefined;
const database = () => (connection ??= connect());

// A reload can interrupt the async existence check below. Keep only the
// pending position in this tab, never prose, credentials or a library row.
const pendingKey = (id: string) => "lesy.pending." + id;
function resume(item: Item): Item {
  try {
    const raw = sessionStorage.getItem(pendingKey(item.id));
    if (raw) {
      const saved = JSON.parse(raw);
      if (
        Number.isSafeInteger(saved.opened) &&
        saved.opened > item.opened &&
        Number.isSafeInteger(saved.word) &&
        saved.word >= 0
      )
        return { ...item, opened: saved.opened, word: saved.word };
    }
  } catch {
    /* IndexedDB remains authoritative if session storage is unavailable. */
  }
  return item;
}
function clearPending(key: string, expected?: string) {
  try {
    if (!expected || sessionStorage.getItem(key) === expected)
      sessionStorage.removeItem(key);
  } catch {
    /* optional tab storage */
  }
}

export async function shelf() {
  const list = await (await database()).getAll("items");
  if (!list.some((item) => item.id === sample.id)) list.push(sample);
  return list.map(resume).sort((a, b) => b.opened - a.opened);
}

// Legacy records kept the parsed prose, not the archive. Compare every
// passage before reusing a word anchor. A title alone cannot identify a book.
function sameReadingOrder(a: Book, b: Book) {
  return (
    a.title === b.title &&
    a.passages.length === b.passages.length &&
    a.passages.every((p, i) => {
      const other = b.passages[i];
      return (
        p.spine === other.spine &&
        p.paragraph === other.paragraph &&
        p.text === other.text
      );
    })
  );
}

export async function add(file: File, signal: AbortSignal) {
  const book = await openBook(file, signal);
  const db = await database();
  signal.throwIfAborted();
  const tx = db.transaction(["items", "books"], "readwrite");
  // The write may still be waiting on another tab. Abort both stores together.
  function cancel() {
    try {
      tx.abort();
    } catch {
      /* Already committed or aborted. */
    }
  }
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const items = tx.objectStore("items");
    const books = tx.objectStore("books");
    const candidates = (await items.getAll())
      .filter((item) => item.id !== sample.id && item.title === book.title)
      .sort((a, b) => b.opened - a.opened);
    for (const item of candidates) {
      const stored = await books.get(item.id);
      if (!stored || !sameReadingOrder(stored, book)) continue;
      if ((stored.contents?.length ?? 0) > (book.contents?.length ?? 0))
        book.contents = stored.contents;
      await Promise.all([books.put(book, item.id), tx.done]);
      return { book, item: resume(item) };
    }
    const item: Item = {
      id: crypto.getRandomValues(new Uint32Array(4)).join("-"),
      title: book.title,
      word: 0,
      opened: Date.now(),
    };
    await items.put(item);
    await books.put(book, item.id);
    await tx.done;
    return { book, item };
  } catch (error) {
    // A synchronous put failure does not abort preceding writes by itself.
    cancel();
    await tx.done.catch(() => {});
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

export async function read(item: Item) {
  if (item.id === sample.id)
    return openBook(await (await fetch("/sample.epub")).blob());
  const book = await (await database()).get("books", item.id);
  if (!book) throw Error();
  return book;
}

export async function removeImport(id: string) {
  if (id === sample.id) throw new Error("The sample cannot be removed.");
  const tx = (await database()).transaction(["items", "books"], "readwrite");
  await Promise.all([
    tx.objectStore("items").delete(id),
    tx.objectStore("books").delete(id),
    tx.done,
  ]);
  clearPending(pendingKey(id));
}

export async function mark(item: Item, word: number) {
  const opened = Date.now();
  const key = pendingKey(item.id);
  const pending = JSON.stringify({ word, opened });
  try {
    sessionStorage.setItem(key, pending);
  } catch {
    /* optional tab storage */
  }
  try {
    // A reader still open in another tab must not recreate a removed item.
    const tx = (await database()).transaction("items", "readwrite");
    if (
      item.id === sample.id ||
      (await tx.store.getKey(item.id)) !== undefined
    ) {
      await Promise.all([tx.store.put({ ...item, word, opened }), tx.done]);
    } else await tx.done;
  } finally {
    clearPending(key, pending);
  }
}
