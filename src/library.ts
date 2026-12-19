import type { IndexCheck } from "./navigation";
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

export async function shelf() {
  const list = await (await database()).getAll("items");
  if (!list.some((item) => item.id === sample.id)) list.push(sample);
  return list.sort((a, b) => b.opened - a.opened);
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

export type ReadingSession = {
  book: Book;
  item: Item;
  refresh?: { previous: number; found: number; checks: IndexCheck[] };
};
export async function add(file: File): Promise<ReadingSession> {
  const checks: IndexCheck[] = [];
  const book = await openBook(file, checks);
  const tx = (await database()).transaction(["items", "books"], "readwrite");
  const items = tx.objectStore("items");
  const books = tx.objectStore("books");
  const candidates = (await items.getAll())
    .filter((item) => item.id !== sample.id && item.title === book.title)
    .sort((a, b) => b.opened - a.opened);
  for (const item of candidates) {
    const stored = await books.get(item.id);
    if (!stored || !sameReadingOrder(stored, book)) continue;
    const previous = stored.contents?.length ?? 0;
    const found = book.contents?.length ?? 0;
    if (previous > found) book.contents = stored.contents;
    await Promise.all([books.put(book, item.id), tx.done]);
    return { book, item, refresh: { previous, found, checks } };
  }
  const item: Item = {
    id: crypto.getRandomValues(new Uint32Array(4)).join("-"),
    title: book.title,
    word: 0,
    opened: Date.now(),
  };
  await Promise.all([items.put(item), books.put(book, item.id), tx.done]);
  return { book, item };
}

export async function read(item: Item) {
  if (item.id === sample.id)
    return openBook(await (await fetch("/sample.epub")).blob());
  const book = await (await database()).get("books", item.id);
  if (!book) throw Error();
  return book;
}

export async function mark(item: Item, word: number) {
  await (await database()).put("items", { ...item, word, opened: Date.now() });
}
