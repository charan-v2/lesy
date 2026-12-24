import dictionarySource from "../server/dictionary/source.json";
import { allowHelp, permitted, dismissTip } from "./preferences";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AuthClient, Session } from "@supabase/auth-js";
import { allowance, type Allowance } from "./help";
import { clearSentenceHelpCache } from "./sentenceHelp";

type Identity = Session | { guest: true; user: { id: string; email?: never } };
type State = {
  auth?: InstanceType<typeof AuthClient>;
  session?: Identity;
  quota?: Allowance;
  busy?: boolean;
  error?: boolean;
};
let qaSession = false;
let state: State = {};
const listeners = new Set<() => void>();
function change(next: State) {
  state = next;
  listeners.forEach((f) => f());
}
export function useAccount() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => state,
  );
}
export const cachePrefix = "lesy.explanations.v2.";
export function clearCache(book?: string) {
  clearSentenceHelpCache(book);
  try {
    for (const key of Object.keys(sessionStorage))
      if (
        key.startsWith(cachePrefix) &&
        (!book || key.startsWith(cachePrefix + book + "."))
      )
        sessionStorage.removeItem(key);
  } catch {
    /* Session storage may be disabled. */
  }
}
export async function helpRequest(
  session: Identity,
  body: unknown,
  headers: Record<string, string>,
) {
  return fetch("/api/help", {
    method: "POST",
    headers: {
      ...(qaSession ? { "x-lesy-qa": "quality-v4" } : {}),
      ...("guest" in session
        ? { "x-lesy-browser": session.user.id }
        : { authorization: "Bearer " + session.access_token }),
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(60000),
  });
}
export async function sentenceHelpRequest(
  session: Identity,
  body: unknown,
  headers: Record<string, string>,
) {
  return fetch("/api/help", {
    method: "POST",
    headers: {
      ...(qaSession ? { "x-lesy-qa": "quality-v4" } : {}),
      ...("guest" in session
        ? { "x-lesy-browser": session.user.id }
        : { authorization: "Bearer " + session.access_token }),
      "content-type": "application/json",
      accept: "application/x-ndjson",
      ...headers,
    },
    body: JSON.stringify(body),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(60000),
  });
}
let revision = 0;
export async function refresh() {
  const session = state.session;
  if (!session || state.busy) return;
  const version = ++revision;
  try {
    const res = await helpRequest(
      session,
      {},
      { "x-lesy-action": "allowance" },
    );
    if (!res.ok) throw Error();
    const quota = allowance.parse((await res.json()).allowance);
    if (version === revision) change({ ...state, quota, error: false });
  } catch {
    if (version === revision) change({ ...state, error: true });
  }
}
export function begin(session: Identity) {
  if (state.busy || session !== state.session) return;
  const version = ++revision;
  change({ ...state, busy: true });
  return (quota?: Allowance) => {
    if (version !== revision) return false;
    change({ ...state, busy: false, quota: quota ?? state.quota });
    if (!quota) void refresh();
    return true;
  };
}
export async function configure(qa = false) {
  qaSession = qa;
  try {
    const init = () =>
      fetch("/api/help", {
        headers: qa
          ? { "x-lesy-qa": "quality-v4" }
          : { "x-lesy-init": "browser" },
        cache: "no-store",
        redirect: "error",
      });
    const response =
      !qa && navigator.locks
        ? await navigator.locks.request("lesy.guest.init", init)
        : await init();
    if (!response.ok) return;
    const { authUrl, publicKey, password, guest } = await response.json();
    if (!qa && typeof guest === "string") {
      change({ session: { guest: true, user: { id: guest } } });
      return;
    }
    if (qa && password !== true) return;
    if (
      !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(authUrl) ||
      !publicKey.startsWith("sb_publishable_")
    )
      return;
    const { AuthClient } = await import("@supabase/auth-js");
    const auth = new AuthClient({
      url: authUrl + "/auth/v1",
      headers: { apikey: publicKey },
      storageKey: qa ? "lesy.qa" : "lesy.session",
      storage: qa ? undefined : sessionStorage,
      detectSessionInUrl: false,
      persistSession: !qa,
      autoRefreshToken: !qa,
      fetch: (url, init) =>
        fetch(url, {
          ...init,
          redirect: "error",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(12000),
        }),
    });
    auth.onAuthStateChange((event, session) => {
      if (
        event === "TOKEN_REFRESHED" &&
        session?.user.id === state.session?.user.id
      ) {
        change({ ...state, session: session ?? undefined });
        return;
      }
      if (
        !session ||
        (state.session && state.session.user.id !== session.user.id)
      )
        clearCache();
      revision++;
      change({ auth, session: session ?? undefined });
      if (session) void refresh();
    });
  } catch {
    /* Local reading needs no session. */
  }
}
function Privacy() {
  const [enabled, setEnabled] = useState(permitted);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const sync = () => setEnabled(permitted());
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  return (
    <>
      <p>AI help is {enabled ? "on" : "off"}</p>
      {enabled ? (
        <button
          onClick={() => {
            setFailed(!allowHelp(false));
            setEnabled(permitted());
          }}
        >
          Withdraw consent
        </button>
      ) : (
        <small>We’ll ask before sending a new lookup.</small>
      )}
      {failed && (
        <p role="alert">
          Couldn’t update this browser’s preference. Check site storage.
        </p>
      )}
    </>
  );
}
function PrivacyDetails() {
  return (
    <details className="privacy-details">
      <summary>Privacy &amp; data</summary>
      <p>
        A 30-day cookie tracks this browser’s AI allowance. Shared networks have
        hourly limits. Saved help stays in this tab.
      </p>
      <p>
        Only individual words are sent to Lesy’s dictionary; the passage stays
        on your device. Dictionary lookups are free and do not use AI.
      </p>
      <p>
        For new AI help, OpenRouter and Parasail receive the current paragraph
        and any selected word from a sample or imported book. One lookup may
        analyze two nearby sentences in that paragraph. The rest stays here.
      </p>
      <h3>Dictionary sources &amp; licenses</h3>
      <p>{dictionarySource.attribution}</p>
      <p>
        Lesy uses adapted and compacted dictionary entries, including selected
        English glosses and normalized forms; contextual AI suggestions may
        select a sense. Dictionary data remains under its original license.
      </p>
      <p>
        <a href="https://kaikki.org/dictionary/German/" target="_blank" rel="noreferrer">Wiktionary via Kaikki</a>
        {" · "}
        <a href={dictionarySource.sourceNotice} target="_blank" rel="noreferrer">Wiktionary contributors and copyright</a>
        {" · "}
        <a href={dictionarySource.licenseUrl} target="_blank" rel="noreferrer">{dictionarySource.license}</a>
        {" · "}
        <a href={dictionarySource.sourceUrl} target="_blank" rel="noreferrer">Source dataset</a>
      </p>
    </details>
  );
}
export function Account({ children }: { children?: React.ReactNode }) {
  const { auth, session, quota, error } = useAccount();
  const [email, setEmail] = useState(""),
    [code, setCode] = useState("");
  const [sent, setSent] = useState(false),
    [working, setWorking] = useState(false),
    [problem, setProblem] = useState("");
  useEffect(() => {
    if (!quota || error) return;
    const timer = setTimeout(
      () => void refresh(),
      quota.code === "busy"
        ? 5000
        : Math.max(1000, quota.resetAt * 1000 - Date.now() + 250),
    );
    return () => clearTimeout(timer);
  }, [quota, error]);
  if (session && "guest" in session)
    return (
      <div className="access">
        {!children && <strong>AI reading help</strong>}
        {quota && (
          <small>
            {quota.remaining} of 30 left · Resets at midnight in Berlin
          </small>
        )}
        {error ? (
          <aside role="alert">Help unavailable. Check cookies or reload.</aside>
        ) : !quota ? (
          <div role="status">Checking allowance…</div>
        ) : null}
        {children ?? <Privacy />}
      </div>
    );
  if (!auth) return <div className="notice">Live help isn’t enabled here.</div>;
  async function submit() {
    if (!auth || working) return;
    setWorking(true);
    setProblem("");
    try {
      if (sent) {
        const { error, data } = await auth.verifyOtp({
          email: email.trim(),
          token: code.trim(),
          type: "email",
        });
        if (error || !data.session) throw Error();
        setSent(false);
        setCode("");
      } else {
        const { error } = await auth.signInWithOtp({
          email: email.trim(),
          options: { shouldCreateUser: true },
        });
        if (error) throw Error();
        setSent(true);
      }
    } catch {
      setProblem(
        sent
          ? "Check the code or request another."
          : "Couldn’t send the code. Please try again later.",
      );
    } finally {
      setWorking(false);
    }
  }
  if (!session)
    return (
      <form
        className="access"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <strong>Sign in for reading help</strong>
        <div>Reading and import stay free without an account.</div>
        {sent ? (
          <label>
            Code sent to {email}
            <input
              required
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{6,10}"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
        ) : (
          <label>
            Email
            <input
              autoComplete="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        )}
        {problem && <aside role="alert">{problem}</aside>}
        <button className="primary" disabled={working}>
          {working ? "Please wait…" : sent ? "Verify code" : "Email me a code"}
        </button>
        {sent && (
          <button
            type="button"
            disabled={working}
            onClick={() => {
              setCode("");
              setSent(false);
              setProblem("");
            }}
          >
            Change email or resend
          </button>
        )}
      </form>
    );
  return (
    <div className="access">
      {children === undefined && <span>{session.user.email}</span>}
      {quota && (
        <small>
          {quota.remaining} of 30 left · Resets at midnight in Berlin
        </small>
      )}
      {error ? (
        <>
          <aside role="alert">
            Live help is unavailable. You can keep reading.
          </aside>
          <button onClick={refresh}>Check again</button>
        </>
      ) : !quota ? (
        <div role="status">Checking allowance…</div>
      ) : null}
      {children === undefined && quota?.code === "shared" && (
        <aside role="alert">
          {qaSession
            ? "This QA session cannot make further requests."
            : "The shared reading budget is used up."}
        </aside>
      )}
      {children === undefined && quota?.remaining === 0 && (
        <aside role="alert">You’ve used today’s 30 lookups.</aside>
      )}
      {children !== undefined ? (
        children
      ) : (
        <button
          disabled={working}
          onClick={async () => {
            setWorking(true);
            setProblem("");
            try {
              const { error } = await auth.signOut({ scope: "local" });
              if (error) throw Error();
            } catch {
              setProblem("Couldn’t sign out. Try again.");
            } finally {
              setWorking(false);
            }
          }}
        >
          Sign out
        </button>
      )}
      {problem && <aside role="alert">{problem}</aside>}
    </div>
  );
}
export function User() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        aria-label="User"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
          void refresh();
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="23"
          height="23"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        >
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21a8 7 0 0 1 16 0" />
        </svg>
      </button>
      <dialog
        ref={dialog}
        className="user-sheet"
        aria-label="Reading account"
        onClose={() => setOpen(false)}
      >
        <div>
          <header>
            User
            <button aria-label="Close" onClick={() => dialog.current?.close()}>
              ×
            </button>
          </header>
          <div className="content">{open && <><Account /><PrivacyDetails /></>}</div>
        </div>
      </dialog>
    </>
  );
}
export function Tip() {
  const { auth, session } = useAccount();
  const [seen, hide] = useState(() => {
    try {
      return !!localStorage.getItem("lesy.tip");
    } catch {
      return false;
    }
  });
  useEffect(() => {
    const done = () => hide(true);
    window.addEventListener("lesy-tip-dismissed", done);
    return () => window.removeEventListener("lesy-tip-dismissed", done);
  }, []);
  return (auth || session) && !seen ? (
    <div className="tip">
      Double-tap a word or hold a sentence for help.
      <button aria-label="Dismiss tip" onClick={dismissTip}>
        ×
      </button>
    </div>
  ) : null;
}
