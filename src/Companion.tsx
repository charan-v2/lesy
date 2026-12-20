import type { Answer } from "./help";
import { useState, useId, type ReactNode } from "react";
type Entry = [string, string, string];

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
  answer,
  text,
  whole,
  initialTab = "Vocabulary",
}: {
  answer: Answer;
  text: string;
  whole: boolean;
  initialTab?: string;
}) {
  const [tab, setTab] = useState(initialTab);
  const [more, expand] = useState(false);
  const [second, reveal] = useState(false);
  const terms: Entry[] = answer.terms.map((t) => [
    t.lemma,
    t.german,
    t.english,
  ]);
  if (!whole || !("translation" in answer))
    return (
      <div className="content">
        <p lang="de" className="excerpt">
          {text}
        </p>
        <Definition entry={terms[0]} />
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
            <p lang="de">{answer.hint}</p>
            {second ? (
              <p lang="de">{answer.strongerHint}</p>
            ) : (
              <button onClick={() => reveal(true)}>Another hint</button>
            )}
          </>
        )}
        {tab === "Translation" && <p>{answer.translation}</p>}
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
