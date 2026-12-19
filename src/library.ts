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

export async function add(file: File) {
  const book = await openBook(file);
  const item: Item = {
    id: crypto.getRandomValues(new Uint32Array(4)).join("-"),
    title: book.title,
    word: 0,
    opened: Date.now(),
  };
  const tx = (await database()).transaction(["items", "books"], "readwrite");
  await Promise.all([
    tx.objectStore("items").put(item),
    tx.objectStore("books").put(book, item.id),
    tx.done,
  ]);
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
