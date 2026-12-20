import { useLayoutEffect, useRef, useState, Fragment } from "react";
import { exampleQuery, passages, type Choice } from "./practice";
import { tokens } from "./help";
import { PracticePilot } from "./PracticePilot";
import type { friendsConfig } from "../server/mode";

type Config = NonNullable<ReturnType<typeof friendsConfig>>;
export function Examples({
  config,
  leave,
}: {
  config: Config;
  leave: () => void;
}) {
  const [choice, select] = useState<Choice>();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    title.current?.focus();
  }, []);
  useLayoutEffect(() => {
    if (choice) dialog.current!.showModal();
  }, [choice]);
  const q = choice && exampleQuery(choice);
  return (
    <main className="library examples">
      <header>
        <strong>Lesy</strong>
        <button onClick={leave}>Library</button>
      </header>
      <h1 tabIndex={-1} ref={title}>
        AI examples
      </h1>
      <div className="notice">
        Choose an underlined word or a whole sentence. Only invited readers can
        request an AI answer.
      </div>
      {(Object.keys(passages) as Choice["example"][]).map((example) => {
        const paragraph = passages[example];
        const words = tokens({ paragraph, selection: null });
        return (
          <section key={example} aria-label={paragraph}>
            <p lang="de">
              {words.map(({ segment, index }, word) => {
                const option = { example, word };
                return (
                  <Fragment key={word}>
                    {exampleQuery(option) ? (
                      <button
                        aria-haspopup="dialog"
                        onClick={() => select(option)}
                      >
                        {segment}
                      </button>
                    ) : (
                      segment
                    )}
                    {paragraph.slice(
                      index + segment.length,
                      words[word + 1]?.index,
                    )}
                  </Fragment>
                );
              })}
            </p>
            <button
              aria-haspopup="dialog"
              onClick={() => select({ example, word: null })}
            >
              Paragraph help
            </button>
          </section>
        );
      })}
      <dialog
        ref={dialog}
        aria-label="AI help"
        onClose={() => select(undefined)}
      >
        <div>
          <header>
            German practice
            <button
              className="close"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              ×
            </button>
          </header>
          {choice && q && (
            <PracticePilot
              key={choice.example + ":" + choice.word}
              config={config}
              q={q}
              choice={choice}
              back={() => dialog.current?.close()}
              tab="Vocabulary"
            />
          )}
        </div>
      </dialog>
    </main>
  );
}
