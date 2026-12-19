import { demo } from "./demo";
import { useEffect, useState } from "react";
import { limit, target, validate, type Answer, type Query } from "./help";
import type { Passage } from "./reader";
import { Companion, ParagraphTabs } from "./Companion";

type Mode = "demo" | "live";
type Selection = {
  passage: Passage;
  whole: boolean;
  start: number;
  end: number;
};
const cache = new WeakMap<Passage, Map<string, Promise<Answer>>>();

// A passage object belongs to one immutable book revision in this reader session.
function ask(passage: Passage, q: Query, mode: Mode) {
  const entries = cache.get(passage) ?? new Map<string, Promise<Answer>>();
  cache.set(passage, entries);
  const key = mode + ":" + target(q);
  const existing = entries.get(key);
  if (existing) return existing;
  const pending = fetch("/api/help", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Lesy-Mode": mode },
    body: JSON.stringify(q),
    signal: AbortSignal.timeout(30000),
    redirect: "error",
  })
    .then(async (response) => {
      if (response.status === 422) throw new Error("fixture");
      if (!response.ok) throw Error();
      const result = validate(q, await response.json());
      // Only validated exact occurrences can satisfy another lookup.
      for (const term of result.terms)
        for (const part of term.parts) {
          const id = mode + ":" + part.id;
          if (!entries.has(id))
            entries.set(id, Promise.resolve({ terms: [term] }));
        }
      return result;
    })
    .catch((error) => {
      entries.delete(key);
      throw error;
    });
  entries.set(key, pending);
  return pending;
}

export function Imported({ selection }: { selection: Selection }) {
  const [tab, setTab] = useState("Vocabulary");
  if (import.meta.env.LESY_PREVIEW) {
    const { whole, passage, start, end } = selection;
    const q = {
      paragraph: passage.text,
      selection: whole ? null : { start, end },
    };
    const text = q.paragraph.slice(start, end);
    const fixture = q.paragraph.length <= limit ? demo(q) : null;
    if (fixture)
      return (
        <>
          <small className="source">
            Preview demo · Prepared example, no AI
          </small>
          <Companion
            index={-1}
            whole={whole}
            text={text}
            answer={validate(q, fixture)}
          />
        </>
      );
    if (whole)
      return (
        <ParagraphTabs tab={tab} setTab={setTab}>
          <p className="notice">
            {tab} {tab === "Hints" ? "are" : "is"} unavailable for this passage.
            Live help isn’t enabled on this preview.
          </p>
        </ParagraphTabs>
      );
    return (
      <div className="content">
        <div className="notice">
          Live help isn’t enabled on this preview. There’s no prepared example
          for this selection. Try the built-in sample for reading notes.
        </div>
        <p lang="de">{text}</p>
      </div>
    );
  }
  return <RequestHelp selection={selection} />;
}
function RequestHelp({ selection }: { selection: Selection }) {
  const { passage, whole, start, end } = selection;
  const paragraph = passage.text;
  const text = paragraph.slice(start, end);
  const query: Query = { paragraph, selection: whole ? null : { start, end } };
  const [tab, setTab] = useState("Vocabulary");
  const [mode, setMode] = useState<Mode | "off">();
  const [answer, setAnswer] = useState<Answer>();
  const [state, setState] = useState<"ready" | "loading" | "error" | "fixture">(
    "ready",
  );
  const tooLong = paragraph.length > limit;
  useEffect(() => {
    if (tooLong) return;
    const controller = new AbortController();
    fetch("/api/help", {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
      redirect: "error",
    })
      .then((r) => r.json())
      .then((value) => {
        if (value !== "live" && value !== "demo") {
          setMode("off");
          return;
        }
        setMode(value);
        const prior = cache.get(passage)?.get(value + ":" + target(query));
        if (prior) {
          setState("loading");
          prior.then(setAnswer, () => setState("error"));
        }
      })
      .catch(() => setMode("off"));
    return () => controller.abort();
  }, []);
  async function run() {
    if (!mode || mode === "off") return;
    setState("loading");
    try {
      setAnswer(await ask(passage, query, mode));
    } catch (error) {
      setState(
        error instanceof Error && error.message === "fixture"
          ? "fixture"
          : "error",
      );
    }
  }
  const label = mode === "demo" ? "Local demo" : "OpenAI";
  if (answer)
    return (
      <>
        <small className="source">
          {label} ·{" "}
          {mode === "demo"
            ? "Prepared example"
            : "AI-generated, may be inaccurate"}
        </small>
        <Companion
          initialTab={tab}
          index={-1}
          whole={whole}
          text={text}
          answer={answer}
        />
      </>
    );
  const status = (
    <>
      {tooLong ? (
        <div>This paragraph exceeds the {limit}-character help limit.</div>
      ) : !mode ? (
        <div role="status">Checking availability…</div>
      ) : mode === "off" ? (
        <div>
          Live help isn’t enabled here. Prepared notes are available in the
          built-in sample.
        </div>
      ) : (
        <>
          <div className="notice">
            {mode === "demo"
              ? "Local demo · Prepared answers for two practice sentences. No AI request."
              : "For AI help, Lesy sends this paragraph and your selection to OpenAI. Your book title and other paragraphs stay here. API charges may apply."}
          </div>
          {state === "loading" ? (
            <div role="status">Getting help…</div>
          ) : state === "fixture" ? (
            <div>This selection has no prepared demo answer.</div>
          ) : (
            <>
              {state === "error" && (
                <div role="alert">
                  Help unavailable. Check your connection or try again shortly.
                </div>
              )}
              <button onClick={run}>
                {state === "error"
                  ? "Retry"
                  : mode === "demo"
                    ? "Show demo"
                    : "Send paragraph to OpenAI"}
              </button>
            </>
          )}
        </>
      )}
    </>
  );
  if (whole)
    return (
      <ParagraphTabs tab={tab} setTab={setTab}>
        {status}
      </ParagraphTabs>
    );
  return (
    <div className="content">
      <p lang="de" className="excerpt">
        {text}
      </p>
      {status}
      <details className="original">
        <summary>Selected paragraph</summary>
        <p lang="de">{paragraph}</p>
      </details>
    </div>
  );
}
