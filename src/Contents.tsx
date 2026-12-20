import { contents, type Location } from "./navigation";
import type { Book } from "./reader";

// Resolve stored text locations against the same rendered words used for resume.
// A fragment inside an inline run can be several pages into one paragraph.
export function wordIndex(
  nodes: NodeListOf<HTMLElement>,
  { block, offset }: Location,
) {
  let low = 0,
    high = nodes.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const node = nodes[mid];
    const index = Number(
      node.closest<HTMLElement>("[data-index]")!.dataset.index,
    );
    const end = Number(node.dataset.start) + node.textContent.length;
    if (index < block || (index === block && end <= offset)) low = mid + 1;
    else high = mid;
  }
  return low;
}
export function outline(book: Book, root: HTMLElement) {
  const nodes = root.querySelectorAll<HTMLElement>("[data-start]");
  return contents(book)
    .map((chapter) => ({ ...chapter, word: wordIndex(nodes, chapter) }))
    .filter((row) => row.word < nodes.length);
}
export function atWord(rows: ReturnType<typeof outline>, anchor: number) {
  let current = -1;
  rows.forEach(({ word }, i) => {
    if (word <= anchor && (current < 0 || word > rows[current].word))
      current = i;
  });
  return { rows, current };
}

export function Contents({
  list,
  jump,
}: {
  list: ReturnType<typeof atWord>;
  jump: (word: number) => void;
}) {
  return (
    <nav className="content chapters" aria-label="Chapters">
      {list.rows.map(({ label, word, depth }, i) => (
        <button
          key={i}
          aria-current={i === list.current ? "location" : undefined}
          onClick={() => jump(word)}
          style={{ paddingInlineStart: 12 + depth * 16 }}
        >
          <span>{label}</span>
          {i === list.current && <span aria-hidden="true">✓</span>}
        </button>
      ))}
      {!list.rows.length && <p>No chapters found.</p>}
    </nav>
  );
}
