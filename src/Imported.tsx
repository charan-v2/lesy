import { supported, train } from "./practice";
import { useEffect, useState } from "react";
import { limit, target, validate, type Answer, type Query } from "./help";
import { PracticePilot } from "./PracticePilot";
import type { practiceConfig } from "../server/mode";
import type { Passage } from "./reader";
import { Companion, ParagraphTabs } from "./Companion";

type Mode = "demo" | "preview";
const buildMode: Mode | "off" = import.meta.env.LESY_HELP;
const pilotConfig: ReturnType<typeof practiceConfig> = import.meta.env
  .LESY_PILOT;
const unavailable = new Error("Unavailable");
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
    headers: {
      "Content-Type": "application/json",
      "X-Lesy-Mode": mode,
      "X-Lesy-Consent": "send-selection",
    },
    mode: "same-origin",
    body: JSON.stringify(q),
    signal: AbortSignal.timeout(30000),
    redirect: "error",
  })
    .then(async (response) => {
      if ([401, 403, 404, 422].includes(response.status)) throw unavailable;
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
  const { passage, whole, start, end } = selection;
  const paragraph = passage.text;
  const text = paragraph.slice(start, end);
  const query: Query = { paragraph, selection: whole ? null : { start, end } };
  const [tab, setTab] = useState("Vocabulary");
  const [pilot, showPilot] = useState(false);
  const [answer, setAnswer] = useState<Answer>();
  const [state, setState] = useState<
    "checking" | "off" | "ready" | "loading" | "error" | "unavailable"
  >("checking");
  const tooLong = paragraph.length > limit;
  const eligible = !tooLong && supported(query);
  const preview = buildMode === "preview";
  const label = preview ? "Preview demo" : "Local demo";
  // The parent keys this component by passage and exact range. Dismissal
  // detaches this view without losing a reusable, consented request.
  useEffect(() => {
    if (buildMode === "off" || !eligible) {
      setState("off");
      return;
    }
    const controller = new AbortController();
    async function initialize() {
      if (buildMode === "demo") {
        try {
          const r = await fetch("/api/help", {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(5000),
            ]),
            redirect: "error",
          });
          if (!r.ok || (await r.json()) !== "demo") throw Error();
        } catch {
          setState("off");
          return;
        }
      }
      const prior = cache.get(passage)?.get(buildMode + ":" + target(query));
      if (prior) void display(prior);
      else setState("ready");
    }
    void initialize();
    return () => controller.abort();
  }, []);
  async function display(pending: Promise<Answer>) {
    setState("loading");
    try {
      setAnswer(await pending);
    } catch (error) {
      setState(error === unavailable ? "unavailable" : "error");
    }
  }
  function run() {
    if (
      buildMode !== "off" &&
      eligible &&
      (state === "ready" || state === "error")
    )
      void display(ask(passage, query, buildMode));
  }
  const practice =
    preview &&
    pilotConfig &&
    location.origin === pilotConfig.origin &&
    paragraph === train &&
    (whole || (start === 3 && end === 8)) &&
    Date.now() >= pilotConfig.start &&
    Date.now() < pilotConfig.end;
  if (pilot && practice && pilotConfig)
    return (
      <PracticePilot
        config={pilotConfig}
        q={query}
        tab={tab}
        back={() => showPilot(false)}
      />
    );
  const access = practice ? (
    <button onClick={() => showPilot(true)}>OpenRouter pilot</button>
  ) : null;
  if (answer)
    return (
      <>
        <small className="source">{label} · Prepared example, no AI</small>
        {access}
        <Companion
          initialTab={tab}
          index={-1}
          whole={whole}
          text={text}
          answer={answer}
        />
      </>
    );
  const status = tooLong ? (
    <div>This paragraph exceeds the {limit}-character help limit.</div>
  ) : state === "checking" ? (
    <div role="status">Checking availability…</div>
  ) : state === "off" || state === "unavailable" ? (
    <div className="notice">
      {preview
        ? "Live help isn’t enabled on this preview."
        : "Live help isn’t enabled here."}{" "}
      {state === "unavailable"
        ? "The demo is unavailable."
        : buildMode !== "off" && !eligible
          ? label + " is unavailable for this selection."
          : "Try the built-in sample for prepared notes."}
    </div>
  ) : state === "loading" ? (
    <div role="status">Getting help…</div>
  ) : (
    <>
      <div className="notice">
        {preview
          ? "Preview demo · Send this practice paragraph and your selection to Lesy for a prepared answer. No AI. The rest of your book stays here."
          : "Local demo · Send this practice paragraph and your selection to the local server for a prepared answer. No AI."}
      </div>
      {state === "error" && (
        <div role="alert">Help unavailable. Try again shortly.</div>
      )}
      <button onClick={run}>
        {state === "error"
          ? "Retry"
          : preview
            ? "Send example to Lesy"
            : "Show demo"}
      </button>
      {access}
      {whole && (
        <details className="original">
          <summary>Selected paragraph</summary>
          <p lang="de">{paragraph}</p>
        </details>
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
