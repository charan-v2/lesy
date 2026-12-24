import { allowHelp, permitted, dismissTip } from "./preferences";
import { useRef, useState, useId, useEffect, type ReactNode } from "react";
import type { Passage } from "./reader";
import {
  Account,
  useAccount,
  begin,
  cachePrefix,
  helpRequest,
  refresh,
} from "./account";
import {
  vocabulary,
  paraphrase,
  allowance,
  consent,
  limit,
  target,
  tokens,
  validate,
  mergeAnswers,
  termForWord,
  type Answer,
  type Query,
} from "./help";
import {
  lookupDictionary,
  type DictionaryEntry,
  type DictionaryResponse,
} from "./dictionary";

type Hit = { passage: Passage; start: number; end: number; whole: boolean };
function Result({
  answer,
  word,
  wordForm,
  tab,
}: {
  answer: Answer;
  word: number | null;
  wordForm?: string;
  tab: string;
}) {
  if (word === null && tab === "Hints")
    return (
      <div className="result" lang="en">
        <p>{answer.hint}</p>
        <details>
          <summary lang="en">Another hint</summary>
          <p>{answer.strongerHint}</p>
        </details>
      </div>
    );
  if (word === null && tab === "Translation")
    return (
      <div className="result" lang="en">
        <p>{answer.translation}</p>
      </div>
    );
  const focused =
    word === null || wordForm === undefined
      ? undefined
      : termForWord(answer, word, wordForm);
  const terms =
    word === null
      ? vocabulary(answer.terms)
      : focused
        ? [focused]
        : [];
  if (!terms.length)
    return <p>No vocabulary matches. Hints and Translation are available.</p>;

  return (
    <>
      {terms.map((t) => (
        <div className="result" key={t.parts[0].id}>
          <div className="definition">
            <strong lang="de">{t.lemma}</strong>
            {t.pos && <small lang="en">{t.pos}</small>}
          </div>
          <p lang="en">{t.english}</p>
          {paraphrase(t) && (
            <p className="meaning" lang="de">
              {paraphrase(t)}
            </p>
          )}
        </div>
      ))}
    </>
  );
}
async function cacheKey(book: string, passage: Passage, user: string) {
  const bytes = new TextEncoder().encode(
    JSON.stringify([
      user,
      consent,
      passage.spine,
      passage.paragraph,
      passage.text,
    ]),
  );
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return cachePrefix + book + "." + Array.from(hash).join("-");
}
function Help({
  bookId,
  selection,
  tab,
}: {
  bookId: string;
  selection: Hit;
  tab: string;
}) {
  const { passage, whole, start, end } = selection;
  const { session, quota, busy, error } = useAccount();
  const [cooldown, setCooldown] = useState(false);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(false), 60000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  const [problem, report] = useState(false);
  const [cache, setCache] = useState<{
    key: string;
    user: string;
    answers: Answer[];
  }>();
  const q: Query = {
    paragraph: passage.text,
    selection: whole ? null : { start, end },
  };
  const user = session?.user.id;
  const oversize = q.paragraph.length > limit;
  useEffect(() => {
    if (!user || oversize) return;
    let active = true;
    cacheKey(bookId, passage, user)
      .then((key) => {
        if (!active) return;
        let answers: Answer[] = [];
        try {
          const raw = JSON.parse(sessionStorage.getItem(key) ?? "[]");
          if (Array.isArray(raw))
            answers = raw.map((a) =>
              validate({ paragraph: passage.text, selection: null }, a),
            );
        } catch {
          /* Never trust a restored result. */
        }
        setCache({ key, user, answers });
      })
      .catch(() => report(true));
    return () => {
      active = false;
    };
  }, [user, bookId, passage, busy, oversize]);
  useEffect(() => {
    void refresh();
  }, []);
  // This component mounts once per deliberate reader selection. Consume the
  // gesture once, even if a tab switch, quota update or failed request rerenders it.
  const guest = !!session && "guest" in session;
  const remembered = guest && permitted();
  const automatic = useRef(remembered && !busy);
  useEffect(() => {
    if (!automatic.current || !cache || cache.user !== user || !quota) return;
    automatic.current = false;
    if (
      !guest ||
      !permitted() ||
      busy ||
      problem ||
      error ||
      quota.code !== "ok" ||
      !quota.remaining ||
      oversize ||
      /[\r\n\u2028\u2029]/.test(q.paragraph)
    )
      return;
    try {
      target(q);
    } catch {
      return;
    }
    void send();
  }, [cache, user, quota, busy, problem, error, guest]);
  if (!session) return <Account />;
  let word: number | null;
  try {
    if (oversize || /[\r\n\u2028\u2029]/.test(q.paragraph)) throw Error();
    word = target(q);
  } catch {
    return (
      <div className="notice">
        Select a paragraph of up to {limit} characters with readable words.
      </div>
    );
  }
  if (!cache || cache.user !== user)
    return (
      <div role="status">
        {problem
          ? "Help is unavailable on this device."
          : "Checking saved help…"}
      </div>
    );
  const answers = cache.answers;
  const wordForm = word === null ? undefined : tokens(q)[word].segment;
  const answer =
    word === null
      ? answers[0]
      : answers.find(
          (a) => wordForm && termForWord(a, word, wordForm) !== undefined,
        );
  async function send(agree = false) {
    if (!session || !cache || answer) return;
    automatic.current = false;
    if (guest && !agree && !permitted()) return;
    const finish = begin(session);
    if (!finish) return;
    if (guest && agree) allowHelp(true);
    report(false);
    try {
      const res = await helpRequest(session, q, {
        "x-lesy-consent": consent,
        "idempotency-key": crypto.randomUUID(),
      });
      const data = await res.json();
      const meter = allowance.parse(data.allowance);
      if (!res.ok) {
        if (finish(meter)) {
          report(true);
          if (res.status === 503 && data.providerBusy === true)
            setCooldown(true);
        }
        return;
      }
      const result = validate(q, data.answer);
      if (!finish(meter)) return;
      dismissTip();
      const updated = cache.answers.length
        ? [
            mergeAnswers(
              cache.answers[0],
              result,
              word === null ? undefined : word,
            ),
            ...cache.answers.slice(1),
          ]
        : [result];
      try {
        sessionStorage.setItem(cache.key, JSON.stringify(updated));
      } catch {
        /* The visible result remains usable. */
      }
      setCache({ ...cache, answers: updated });
    } catch {
      if (finish()) report(true);
    }
  }
  return (
    <Account>
      {answer ? (
        <Result answer={answer} word={word} wordForm={wordForm} tab={tab} />
      ) : busy || quota?.code === "busy" ? (
        <div role="status">Preparing reading help…</div>
      ) : cooldown ? (
        <aside role="alert">
          The AI service is busy. Your daily allowance is unchanged. Please wait
          a minute before trying again.
        </aside>
      ) : quota?.code === "network" ? (
        <aside role="alert">
          This network has reached its hourly limit. Try again next hour.
        </aside>
      ) : quota?.code === "shared" ? (
        <aside role="alert">
          The shared reading budget is used up. You can still read and use saved
          help.
        </aside>
      ) : quota?.remaining === 0 ? (
        <aside role="alert">
          You’ve used today’s 30 lookups. Try again at midnight in Berlin.
        </aside>
      ) : quota && !error ? (
        <>
          {problem && (
            <aside role="alert">
              Couldn’t get a new explanation. Try again when ready.
            </aside>
          )}
          {answers.length > 0 && (
            <span>This word isn’t in the saved explanation.</span>
          )}
          {guest ? (
            !remembered && (
              <div>
                Allow this and future AI help requests in this browser. When
                you choose AI help in a sample or imported book, OpenRouter and
                Parasail receive the current paragraph and any selected word.
                Ordinary dictionary lookup sends only the selected word to
                Lesy’s dictionary; the passage stays here. Withdraw consent in
                User.
              </div>
            )
          ) : (
            <div>
              {whole
                ? "Send this paragraph"
                : "Send this paragraph and the selected word"}{" "}
              to OpenRouter and Parasail for one lookup. The rest of the book
              stays on this device.
            </div>
          )}
          <button className="primary" onClick={() => void send(!remembered)}>
            {guest
              ? remembered
                ? problem
                  ? "Retry lookup"
                  : "Get help"
                : "Allow and get help"
              : problem
                ? "Retry lookup"
                : "Send for one lookup"}
          </button>
        </>
      ) : null}
    </Account>
  );
}
export function SelectionHelp({
  selection,
  bookId,
  dictionaryFirst = true,
}: {
  selection: Hit;
  bookId: string;
  dictionaryFirst?: boolean;
}) {
  const { passage, whole, start, end } = selection;
  const [tab, setTab] = useState("Vocabulary");
  if (!whole && !dictionaryFirst)
    return (
      <div className="content">
        <p className="excerpt" lang="de">
          {passage.text.slice(start, end)}
        </p>
        <Help bookId={bookId} selection={selection} tab={tab} />
      </div>
    );
  if (!whole)
    return (
      <div className="content">
        <p className="excerpt" lang="de">
          {passage.text.slice(start, end)}
        </p>
        <DictionaryCard word={passage.text.slice(start, end)} />
        <p className="dictionary-privacy">
          Only this word is sent to Lesy’s dictionary; the passage stays here.
        </p>
        <ContextualHelp bookId={bookId} selection={selection} tab={tab} />
      </div>
    );
  return (
    <ParagraphTabs tab={tab} setTab={setTab}>
      <Help bookId={bookId} selection={selection} tab={tab} />
      <details className="original">
        <summary>Original paragraph</summary>
        <p lang="de">{passage.text}</p>
      </details>
    </ParagraphTabs>
  );
}

function ContextualHelp({
  bookId,
  selection,
  tab,
}: {
  bookId: string;
  selection: Hit;
  tab: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="contextual-help">
      <button
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Hide contextual AI" : "Optional contextual AI"}
      </button>
      {open && <Help bookId={bookId} selection={selection} tab={tab} />}
    </section>
  );
}

function posName(pos: DictionaryEntry["pos"]) {
  const names: Partial<Record<DictionaryEntry["pos"], string>> = {
    adj: "adjective",
    adv: "adverb",
    conj: "conjunction",
    det: "determiner",
    intj: "interjection",
    num: "number",
    prep: "preposition",
    pron: "pronoun",
  };
  return names[pos] ?? pos.replaceAll("_", " ");
}

function articles(entry: DictionaryEntry) {
  if (entry.pos !== "noun" || !entry.gender?.length) return "";
  return entry.gender
    .map((gender) => ({ m: "der", f: "die", n: "das" })[gender])
    .join(" / ");
}

function DictionaryCard({ word }: { word: string }) {
  const [attempt, retry] = useState(0);
  const [state, setState] = useState<
    | { word: string; loading: true }
    | { word: string; loading: false; result: DictionaryResponse }
    | { word: string; loading: false; error: true }
  >({ word, loading: true });
  useEffect(() => {
    let active = true;
    setState({ word, loading: true });
    void lookupDictionary(word)
      .then((result) => {
        if (active) setState({ word, loading: false, result });
      })
      .catch(() => {
        if (active) setState({ word, loading: false, error: true });
      });
    return () => {
      active = false;
    };
  }, [word, attempt]);

  if (state.word !== word || state.loading)
    return <p role="status">Looking up the dictionary…</p>;
  if ("error" in state)
    return (
      <aside role="alert">
        Dictionary unavailable.
        <button onClick={() => retry((value) => value + 1)}>Try again</button>
      </aside>
    );
  const { result } = state;
  return (
    <section className="dictionary-card" aria-label="German dictionary">
      {result.found ? (
        result.entries.map((entry) => (
          <div className="dictionary-entry" key={entry.id}>
            <div className="definition">
              <strong lang="de">{entry.lemma}</strong>
              <small lang="en">{posName(entry.pos)}</small>
            </div>
            {entry.pos === "noun" && (
              <p lang="en" className="dictionary-forms">
                {articles(entry) && (
                  <span lang="de">{articles(entry)} </span>
                )}
                {entry.plural?.length ? (
                  <>
                    · plural:{" "}
                    <span lang="de">{entry.plural.join(", ")}</span>
                  </>
                ) : null}
              </p>
            )}
            {entry.match === "form" && (
              <p className="dictionary-forms">
                Inflected form of <span lang="de">{entry.lemma}</span>
              </p>
            )}
            <ul>
              {entry.senses.map((sense) => (
                <li key={sense.id} lang="en">
                  {sense.gloss}
                </li>
              ))}
            </ul>
          </div>
        ))
      ) : (
        <p>No dictionary entry found.</p>
      )}
      <footer className="dictionary-attribution">
        <span>{result.attribution.text}</span>
        <a
          href={result.attribution.licenseUrl}
          target="_blank"
          rel="noreferrer"
        >
          CC BY-SA 4.0
        </a>
        <details>
          <summary>Source details</summary>
          <p>Dataset {result.attribution.datasetVersion}</p>
          <a
            href={result.attribution.sourceUrl}
            target="_blank"
            rel="noreferrer"
          >
            Kaikki source
          </a>
        </details>
      </footer>
    </section>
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
      >
        {children}
      </div>
    </>
  );
}
