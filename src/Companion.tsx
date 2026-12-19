import type { Answer } from "./help";
import { useState } from "react";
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
}: {
  index: number;
  answer?: Answer;
  text: string;
  whole: boolean;
}) {
  const [tab, setTab] = useState("Vocab");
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
      <div className="tabs" role="group" aria-label="Paragraph help">
        {["Vocab", "Hints", "Translation"].map((name) => (
          <button
            key={name}
            aria-pressed={name === tab}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="content" key={tab}>
        {tab === "Vocab" && (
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
      </div>
    </>
  );
}
