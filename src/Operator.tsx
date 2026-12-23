import { testEmail, finalEmail } from "./operatorIdentity";
import { AuthClient } from "@supabase/auth-js";
import { useState, useEffect, useRef } from "react";

const key = "lesy.operator";
const verifier = key + "-code-verifier";
async function client(final: boolean) {
  const cfg = await fetch("/api/help", {
    headers: {
      "x-lesy-action": final ? "operator-model-config" : "operator-config",
    },
    redirect: "error",
    cache: "no-store",
  });
  if (!cfg.ok) throw Error();
  const { authUrl, publicKey, password } = await cfg.json();
  const memory = new Map<string, string>();
  return {
    password,
    auth: new AuthClient({
      fetch: (url, init) => fetch(url, { ...init, redirect: "error" }),
      url: authUrl + "/auth/v1",
      headers: { apikey: publicKey },
      flowType: "pkce",
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: key,
      storage: {
        getItem: (k) =>
          k === verifier ? localStorage.getItem(k) : (memory.get(k) ?? null),
        setItem(k, v) {
          if (k === verifier) localStorage.setItem(k, v);
          else memory.set(k, v);
        },
        removeItem(k) {
          if (k === verifier) localStorage.removeItem(k);
          else memory.delete(k);
        },
      },
    }),
  };
}
export function Operator({
  code,
  recovery,
  final,
}: {
  code: string | null;
  recovery: boolean;
  final: boolean;
}) {
  const auth = useRef<InstanceType<typeof AuthClient> | null>(null);
  const locked = useRef(false);
  const [phase, set] = useState("Checking access…");
  useEffect(() => {
    void (async () => {
      const { auth: c, password } = await client(final);
      auth.current = c;
      if ((final && recovery) || ((recovery || final) && password !== true))
        throw Error();
      if (password === true) {
        if (code !== null) throw Error();
        set("password");
        return;
      }
      if (code === null) {
        set("email");
        return;
      }
      if (!code || !localStorage.getItem(verifier)) throw Error();
      const result = await c.exchangeCodeForSession(code);
      if (result.error || !result.data.session) throw Error();
      set("ready");
    })().catch(() =>
      set(
        "Access unavailable. Check the staging setting and use the same browser.",
      ),
    );
  }, [code]);
  async function login(password: string) {
    if (locked.current) return;
    locked.current = true;
    set("Signing in…");
    try {
      const { data, error } = await auth.current!.signInWithPassword({
        email: final ? finalEmail : testEmail,
        password,
      });
      if (error || !data.session) throw Error();
      locked.current = false;
      set("ready");
    } catch {
      set("Operator sign-in failed.");
    }
  }
  async function send(email: string) {
    if (locked.current) return;
    locked.current = true;
    set("Sending…");
    try {
      const { error } = await auth.current!.signInWithOtp({
        email,
        options: { emailRedirectTo: location.origin + "/?operator=1" },
      });
      if (error) throw Error();
      set("Open the email link in this browser.");
    } catch {
      set("Could not send the link. Check sender settings.");
    }
  }
  async function run() {
    if (locked.current) return;
    locked.current = true;
    set("Checking the sample…");
    const c = auth.current!;
    try {
      const session = (await c.getSession()).data.session;
      if (!session) throw Error();
      const result = await fetch("/api/help", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(60000),
        headers: {
          authorization: "Bearer " + session.access_token,
          "x-lesy-action": final
            ? "operator-model"
            : recovery
              ? "operator-schema-recovery"
              : "operator-sample",
          "x-lesy-consent": final
            ? "one-model-deepinfra-zdr"
            : recovery
              ? "one-schema-recovery-deepinfra-zdr"
              : "one-original-sample-deepinfra-zdr",
        },
      });
      if (!result.ok) {
        set(
          "Stopped (" +
            result.status +
            "). Check the ledger before taking further action.",
        );
        return;
      }
      const { verb, translation, micros } = await result.json();
      if (!Number.isSafeInteger(micros) || micros < 0) throw Error();
      set(
        "Separable verb " +
          (verb === true ? "passed" : "failed") +
          " · Translation " +
          (translation === true ? "passed" : "failed") +
          " · $" +
          (micros / 1e6).toFixed(6),
      );
    } catch {
      set("Outcome unknown. Check the ledger before taking further action.");
    } finally {
      await c.signOut({ scope: "local" }).catch(() => {});
    }
  }
  return (
    <section style={{ padding: 24, maxWidth: 460, margin: "auto" }}>
      <h1>Operator check</h1>
      {phase === "password" ? (
        <form
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            const field = e.currentTarget.querySelector("input")!;
            const password = field.value;
            field.value = "";
            void login(password);
          }}
        >
          <p>{final ? finalEmail : testEmail}</p>
          <label>
            Operator password{" "}
            <input type="password" required autoComplete="off" />
          </label>
          <button style={{ padding: 14 }}>Sign in for sample</button>
        </form>
      ) : phase === "email" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(String(new FormData(e.currentTarget).get("email")));
          }}
        >
          <label>
            Owner email <input required type="email" name="email" />
          </label>
          <button style={{ padding: 14 }}>Send sign-in link</button>
        </form>
      ) : phase === "ready" ? (
        <>
          <p>
            Send “Er stieg in den Zug ein.” and the selection “stieg” to Qwen3
            235B on DeepInfra via OpenRouter once, with zero data retention.
            This uses the shared $2 budget.
          </p>
          <button style={{ padding: 14 }} onClick={() => void run()}>
            {final
              ? "Run one paid Qwen sample"
              : recovery
                ? "Run one paid recovery sample"
                : "Run one paid sample"}
          </button>
          <button
            style={{ padding: 14 }}
            onClick={() => {
              void auth.current?.signOut({ scope: "local" });
              set("Cancelled.");
            }}
          >
            Cancel
          </button>
        </>
      ) : (
        <p role="status">{phase}</p>
      )}
    </section>
  );
}
