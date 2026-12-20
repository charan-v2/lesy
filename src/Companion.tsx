import type { Answer } from "./help";
import { useState, useId, type ReactNode } from "react";
import { lookup, notes, type Entry } from "./sample";

function Definition({ entry: [lemma, de, en] }: { entry: Entry }) {
  return (
    <div className="definition">
      <h3 lang="de">{lemma}</h3>
      <div lang="de">{de}</div>
      <details>
        <summary>English</summary>
        {en}
      </details>
    </div>
  );
}

export function Companion({
  index,
  answer,
  text,
  whole,
  initialTab = "Vocabulary",
}: {
  index: number;
  answer?: Answer;
  text: string;
  whole: boolean;
  initialTab?: string;
}) {
  const [tab, setTab] = useState(initialTab);
  const [more, expand] = useState(false);
  const [second, reveal] = useState(false);
  const prepared = notes[index];
  const terms: Entry[] = answer
    ? answer.terms.map((t) => [t.lemma, t.german, t.english])
    : prepared.terms.map((w) => lookup(index, w)!);
  const note =
    answer && "translation" in answer
      ? {
          hints: [answer.hint, answer.strongerHint],
          translation: answer.translation,
        }
      : prepared;
  const entry = answer ? terms[0] : lookup(index, text);
  if (!note || !whole)
    return (
      <div className="content">
        <p lang="de" className="excerpt">
          {text}
        </p>
        {entry ? (
          <Definition entry={entry} />
        ) : (
          <div className="notice">
            No note for this word yet. Hold the paragraph for hints and a
            translation.
          </div>
        )}
      </div>
    );
  return (
    <>
      <ParagraphTabs tab={tab} setTab={setTab}>
        {tab === "Vocabulary" && (
          <>
            {terms.slice(0, more ? undefined : 2).map((term, i) => (
              <Definition key={i} entry={term} />
            ))}
            {!more && terms.length > 2 && (
              <button onClick={() => expand(true)}>Show more words</button>
            )}
          </>
        )}
        {tab === "Hints" && (
          <>
            <p lang="de">{note.hints[0]}</p>
            {second ? (
              <p lang="de">{note.hints[1]}</p>
            ) : (
              <button onClick={() => reveal(true)}>Another hint</button>
            )}
          </>
        )}
        {tab === "Translation" && <p>{note.translation}</p>}
        <details className="original">
          <summary>Original paragraph</summary>
          <p lang="de">{text}</p>
        </details>
      </ParagraphTabs>
    </>
  );
}

const labels = ["Vocabulary", "Hints", "Translation"];
export function ParagraphTabs({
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
