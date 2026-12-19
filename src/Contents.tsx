import type { ReadingSession } from "./library";
import { contents, type Chapter } from "./navigation";
import type { Book } from "./reader";

// Resolve stored text locations against the same rendered words used for resume.
// A fragment inside an inline run can be several pages into one paragraph.
export function outline(book: Book, root: HTMLElement, anchor: number) {
  const nodes = root.querySelectorAll<HTMLElement>("[data-start]");
  function locate({ block, offset }: Chapter) {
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
  const rows = contents(book)
    .map((chapter) => ({ ...chapter, word: locate(chapter) }))
    .filter((row) => row.word < nodes.length);
  let current = 0;
  rows.forEach(({ word }, i) => {
    if (
      word <= anchor &&
      (rows[current].word > anchor || word > rows[current].word)
    )
      current = i;
  });
  return { rows, current };
}

export function Contents({
  list,
  jump,
}: {
  list: ReturnType<typeof outline>;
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

export function RefreshNotice({
  refresh,
}: {
  refresh: NonNullable<ReadingSession["refresh"]>;
}) {
  const { previous, found, checks } = refresh;
  return (
    <div className="refresh">
      <div role="status">
        {found > previous
          ? "Index updated."
          : found < previous
            ? "Kept the longer saved index."
            : "File checked. No additional entries found."}{" "}
        Your place is saved.
      </div>
      <details>
        <summary>Index details</summary>
        {!checks.length && <div>No navigation files declared.</div>}
        {checks.map((c) => (
          <div key={c.source}>
            {c.source} ·{" "}
            {c.unreadable
              ? "Unavailable or unreadable"
              : [
                  c.matched + " of " + c.total + " links matched",
                  c.missingDocument && c.missingDocument + " missing document",
                  c.missingAnchor && c.missingAnchor + " missing anchor",
                  c.invalid && c.invalid + " invalid or external",
                  c.unlabeled && c.unlabeled + " unlabeled",
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </div>
        ))}
      </details>
    </div>
  );
}
