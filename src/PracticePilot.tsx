import { useState } from "react";
import { Companion } from "./Companion";
import { validate, type Answer, type Query } from "./help";
import type { practiceConfig } from "../server/mode";
type Config = NonNullable<ReturnType<typeof practiceConfig>>;

// The access token lasts only for this page. Never persist or refresh it.
// The API independently verifies identity and reserves the budget each time.
let token = "";
let sending = false;
export function PracticePilot({
  config,
  q,
  back,
  tab,
}: {
  config: Config;
  q: Query;
  back: () => void;
  tab: string;
}) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code" | "consent" | "stopped">(
    token ? "consent" : "email",
  );
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer>();
  const text = q.selection
    ? q.paragraph.slice(q.selection.start, q.selection.end)
    : q.paragraph;

  async function signIn() {
    if (busy) return;
    setBusy(true);
    try {
      const { AuthClient } = await import("@supabase/auth-js");
      const auth = new AuthClient({
        url: config.authUrl + "/auth/v1",
        headers: { apikey: config.publicKey },
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
        fetch: (url, init) =>
          fetch(url, {
            ...init,
            redirect: "error",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.timeout(12000),
          }),
      });
      if (step === "email") {
        const { error } = await auth.signInWithOtp({
          email,
          options: { shouldCreateUser: false },
        });
        if (error) throw Error();
        setStep("code");
      } else {
        const { data, error } = await auth.verifyOtp({
          email,
          token: code,
          type: "email",
        });
        if (error || !data.session?.access_token) throw Error();
        token = data.session.access_token;
        setCode("");
        setStep("consent");
      }
    } catch {
      setStep("stopped");
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    if (busy || !token || step !== "consent") return;
    if (sending || Date.now() >= config.end) {
      setStep("stopped");
      return;
    }
    sending = true;
    setBusy(true);
    try {
      const result = await fetch("/api/pilot", {
        method: "POST",
        mode: "same-origin",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify(q),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
          "X-Lesy-Mode": "openrouter",
          "X-Lesy-Consent": "send-to-openrouter",
          "Idempotency-Key": crypto.randomUUID(),
        },
      });
      if (!result.ok) {
        if (result.status === 401 || result.status === 403) token = "";
        throw Error();
      }
      setAnswer(validate(q, await result.json()));
    } catch {
      setStep("stopped");
    } finally {
      sending = false;
      setBusy(false);
    }
  }
  if (answer)
    return (
      <>
        <small className="source">
          OpenRouter · AI answer, may be inaccurate
        </small>
        <Companion
          index={-1}
          text={text}
          whole={!q.selection}
          initialTab={tab}
          answer={answer}
        />
      </>
    );
  return (
    <div className="content">
      <strong>OpenRouter practice pilot</strong>
      {busy ? (
        <p role="status">
          {step === "consent" ? "Getting help…" : "Checking access…"}
        </p>
      ) : step === "stopped" ? (
        <p role="alert">
          Pilot unavailable. No automatic retry. You can still use the free
          demo.
        </p>
      ) : step === "consent" ? (
        <>
          <p lang="de">{q.paragraph}</p>
          <p className="notice">
            {q.selection ? "Selected word: " + text : "Whole paragraph"} · Send
            this paragraph and selection to OpenRouter for processing by OpenAI?
            This uses paid credits. The rest of your book stays here.
          </p>
          <button onClick={send}>Send to OpenRouter</button>
          <button
            onClick={() => {
              token = "";
              setStep("email");
            }}
          >
            Forget session
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void signIn();
          }}
        >
          <p className="notice">
            Sign in through Supabase. No book text is sent during sign-in.
          </p>
          {step === "email" ? (
            <label>
              Email
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
          ) : (
            <label>
              Email code
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
          )}
          <button>
            {step === "email" ? "Email me a code" : "Verify code"}
          </button>
        </form>
      )}
      <button onClick={back}>Back to free demo</button>
    </div>
  );
}
