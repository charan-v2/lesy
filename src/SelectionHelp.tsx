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
  validate,
  type Answer,
  type Query,
} from "./help";

type Hit = { passage: Passage; start: number; end: number; whole: boolean };
function termAt(a: Answer, id: number) {
  return a.terms.find((t) => t.parts.some((part) => part.id === id));
}
function Result({
  answer,
  word,
  tab,
}: {
  answer: Answer;
  word: number | null;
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
  const terms =
    word === null ? vocabulary(answer.terms) : [termAt(answer, word)!];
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
  const answer =
    word === null
      ? answers[0]
      : answers.find((a) => termAt(a, word!) !== undefined);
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
      const updated = [...cache.answers, result];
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
        <Result answer={answer} word={word} tab={tab} />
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
                Allow this and future help requests in this browser. When you
                double-tap, hold or choose help in a sample or imported book,
                OpenRouter and Parasail receive the current paragraph and any
                selected word. The rest stays here. Withdraw consent in User.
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
}: {
  selection: Hit;
  bookId: string;
}) {
  const { passage, whole, start, end } = selection;
  const [tab, setTab] = useState("Vocabulary");
  const help = <Help bookId={bookId} selection={selection} tab={tab} />;
  return whole ? (
    <ParagraphTabs tab={tab} setTab={setTab}>
      {help}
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
      {help}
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
      >
        {children}
      </div>
    </>
  );
}
