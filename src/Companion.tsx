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
  text,
  whole,
}: {
  index: number;
  text: string;
  whole: boolean;
}) {
  const [tab, setTab] = useState("Vocab");
  const [more, expand] = useState(false);
  const [second, reveal] = useState(false);
  const note = notes[index];
  const entry = lookup(index, text);
  if (!note || !whole)
    return (
      <>
        <p lang="de" className="excerpt">
          {text}
        </p>
        {note && entry ? (
          <Definition entry={entry} />
        ) : (
          <div className="notice">
            {note
              ? "No note for this word yet. Hold the paragraph for hints and a translation."
              : "Reading notes are available only in the built-in sample. Your EPUB stays on this device."}
          </div>
        )}
      </>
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
            {note.terms.slice(0, more ? undefined : 2).map((word) => (
              <Definition key={word} entry={lookup(index, word)!} />
            ))}
            {!more && note.terms.length > 2 && (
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
