import { useState, useId, type ReactNode } from "react";
import type { Passage } from "./reader";

export function SelectionHelp({
  selection,
}: {
  selection: { passage: Passage; start: number; end: number; whole: boolean };
}) {
  const { passage, whole, start, end } = selection;
  const [tab, setTab] = useState("Vocabulary");
  const status = <div className="notice">Live help isn’t enabled here.</div>;
  return whole ? (
    <ParagraphTabs tab={tab} setTab={setTab}>
      {status}
      <details className="original">
        <summary>Original paragraph</summary>
        <p lang="de">{passage.text}</p>
      </details>
    </ParagraphTabs>
  ) : (
    <div className="content">
      <p className="excerpt" lang="de">
        {passage.text.slice(start, end)}
      </p>
      {status}
    </div>
  );
}

const labels = ["Vocabulary", "Hints", "Translation"];
function ParagraphTabs({
  tab,
  setTab,
  children,
}: {
  tab: string;
  setTab: (name: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <>
      <div className="tabs" role="tablist" aria-label="Paragraph help">
        {labels.map((name, i) => (
          <button
            key={name}
            id={id + name}
            role="tab"
            aria-selected={name === tab}
            tabIndex={name === tab ? 0 : -1}
            aria-controls={id}
            onClick={() => setTab(name)}
            onKeyDown={(e) => {
              const next =
                e.key === "ArrowRight"
                  ? (i + 1) % labels.length
                  : e.key === "ArrowLeft"
                    ? (i + labels.length - 1) % labels.length
                    : e.key === "Home"
                      ? 0
                      : e.key === "End"
                        ? labels.length - 1
                        : null;
              if (next === null) return;
              e.preventDefault();
              setTab(labels[next]);
              document.getElementById(id + labels[next])?.focus();
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div
        className="content"
        role="tabpanel"
        tabIndex={0}
        aria-labelledby={id + tab}
        id={id}
        key={tab}
      >
        {children}
      </div>
    </>
  );
}
