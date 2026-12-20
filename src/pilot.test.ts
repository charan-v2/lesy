import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pilot } from "../server/pilot";
import { reservations } from "../server/reservations";
import { demo } from "../server/demo";
import { train } from "./practice";
import help from "../api/help";

const account = crypto.randomUUID();
const env = {
  VERCEL: "1",
  VERCEL_ENV: "preview",
  VERCEL_GIT_COMMIT_REF: "staging",
  SUPABASE_URL: "https://fixture.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "test-public",
  LESY_PILOT_USER_ID: account,
  OPENROUTER_API_KEY: "test-router",
};
const word = { paragraph: train, selection: { start: 3, end: 8 } };
const origin = "https://preview.example";
function post(body: unknown = word, headers: Record<string, string> = {}) {
  return new Request(origin + "/api/help", {
    method: "POST",
    headers: {
      origin,
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
      "X-Lesy-Mode": "openrouter",
      "X-Lesy-Consent": "send-to-openrouter",
      Authorization: "Bearer test-session",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}
const userURL = env.SUPABASE_URL + "/auth/v1/user";
const routerURL = "https://openrouter.ai/api/v1/responses";
function reply(answer: unknown) {
  return {
    model: "openai/gpt-5.4-mini",
    status: "completed",
    output: [
      {
        type: "message",
        status: "completed",
        role: "assistant",
        content: [{ type: "output_text", text: JSON.stringify(answer) }],
      },
    ],
  };
}
let dir: string;
let db: PGlite;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "lesy-test-"));
  db = new PGlite(dir);
  await db.exec(await readFile("server/pilot.sql", "utf-8"));
}, 30000);
afterAll(async () => {
  await db.close();
  await rm(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  await db.exec("truncate lesy_private.pilot");
  await db.query(
    "insert into lesy_private.pilot(account,request_limit,ceiling_micros) values ($1,5,1000000)",
    [account],
  );
});
async function state() {
  return (
    await db.query(
      "select attempts, active, reserved_micros from lesy_private.pilot",
    )
  ).rows[0];
}

it("PILOT-1 · no hosted route even with all environment values", async () => {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  try {
    expect((await help.fetch(post())).status).toBe(403);
  } finally {
    vi.unstubAllEnvs();
  }
});
it("PILOT-1 · deployment, config, consent, exact selection and input checks fail closed before auth", async () => {
  const network = vi.fn(async () => Response.error());
  for (const key of Object.keys(env)) {
    expect((await pilot(post(), { ...env, [key]: "" }, db, network)).ok).toBe(
      false,
    );
  }
  expect((await pilot(post(), env, undefined, network)).status).toBe(503);
  expect(
    (await pilot(post(), { ...env, VERCEL_ENV: "production" }, db, network))
      .status,
  ).toBe(404);
  for (const req of [
    post(word, { "X-Lesy-Consent": "send-selection" }),
    post(word, { origin: "https://other.example" }),
    post(word, { Authorization: "", "x-user-id": account }),
    post(word, { "Idempotency-Key": "" }),
    post({ ...word, book: "metadata" }),
    post({ ...word, selection: { start: 3, end: 6 } }),
    post({ paragraph: "a".repeat(601), selection: null }),
    post({ paragraph: "Eins\nZwei", selection: null }),
  ])
    expect((await pilot(req, env, db, network)).ok).toBe(false);
  expect(network).not.toHaveBeenCalled();
});
it("PILOT-1 · spoofed, anonymous, rejected and unavailable identities cannot reserve", async () => {
  for (const reply of [
    Response.json({ id: crypto.randomUUID() }),
    Response.json({ id: account, is_anonymous: true }),
    Response.json({ message: "expired" }, { status: 401 }),
    Response.json({ message: "down" }, { status: 503 }),
  ]) {
    const network = vi.fn(async () => reply);
    expect(
      (await pilot(post(word, { "x-user-id": account }), env, db, network)).ok,
    ).toBe(false);
    expect(network).toHaveBeenCalledTimes(1);
  }
  expect(await state()).toMatchObject({ reserved_micros: 0 });
});
it("PILOT-2 · one winner, no stale unlock, no replay after reopening the database", async () => {
  const ledger = reservations(db);
  const ids = Array.from({ length: 12 }, () => crypto.randomUUID());
  const results = await Promise.all(
    ids.map((id) => ledger.reserve(account, id)),
  );
  expect(results.filter(Boolean)).toHaveLength(1);
  const winner = ids[results.indexOf(true)];
  await expect(ledger.finish(account, crypto.randomUUID())).rejects.toThrow();
  expect(await state()).toEqual({
    active: winner,
    reserved_micros: 320000,
    attempts: [winner],
  });
  await ledger.finish(account, winner);
  await db.close();
  db = new PGlite(dir);
  expect(await reservations(db).reserve(account, winner)).toBe(false);
  expect(await state()).toEqual({
    active: null,
    reserved_micros: 320000,
    attempts: [winner],
  });
}, 30000);
it.each(["request_limit=1", "ceiling_micros=639999"])(
  "PILOT-2 · %s blocks a second attempt",
  async (setting) => {
    await db.exec("update lesy_private.pilot set " + setting);
    const ledger = reservations(db);
    const id = crypto.randomUUID();
    expect(await ledger.reserve(crypto.randomUUID(), id)).toBe(false);
    expect(await ledger.reserve(account, id)).toBe(true);
    await ledger.finish(account, id);
    expect(await ledger.reserve(account, crypto.randomUUID())).toBe(false);
    expect(await state()).toMatchObject({ reserved_micros: 320000 });
  },
);
it("PILOT-2 · missing row or failed storage prevents provider use", async () => {
  await db.exec("truncate lesy_private.pilot");
  for (const storage of [
    db,
    {
      query: async () => {
        throw Error();
      },
    },
  ]) {
    const transport = vi.fn(async () => Response.json({ id: account }));
    expect((await pilot(post(), env, storage, transport)).ok).toBe(false);
    expect(transport).toHaveBeenCalledTimes(1);
  }
});
it("PILOT-1 PILOT-2 PILOT-3 · verify session, commit first, then one bounded OpenRouter Responses request per selection", async () => {
  for (const selection of [word.selection, null]) {
    const q = { paragraph: train, selection };
    const req = post(q);
    const calls: string[] = [];
    const answer = demo(q);
    const res = await pilot(req, env, db, async (url, init) => {
      calls.push(String(url));
      const h = new Headers(init?.headers);
      expect(init?.redirect).toBe("error");
      if (url === userURL) {
        expect(init?.body).toBeUndefined();
        expect(h.get("authorization")).toBe("Bearer test-session");
        expect(h.get("apikey")).toBe("test-public");
        return Response.json({ id: account });
      }
      expect(await state()).toMatchObject({
        active: req.headers.get("idempotency-key"),
        reserved_micros: selection ? 320000 : 640000,
      });
      expect(h.get("authorization")).toBe("Bearer test-router");
      expect(h.has("apikey")).toBe(false);
      expect(init?.method).toBe("POST");
      const body = JSON.parse(String(init?.body));
      expect(body).toEqual({
        model: "openai/gpt-5.4-mini",
        store: false,
        stream: false,
        max_output_tokens: 1200,
        provider: {
          only: ["openai"],
          allow_fallbacks: false,
          require_parameters: true,
          data_collection: "deny",
          zdr: true,
          max_price: { prompt: 0.75, completion: 4.5, request: 0 },
        },
        instructions: expect.any(String),
        input: expect.any(String),
        text: {
          format: {
            type: "json_schema",
            name: selection ? "word" : "paragraph",
            strict: true,
            schema: expect.objectContaining({ additionalProperties: false }),
          },
        },
      });
      expect(JSON.parse(body.input)).toEqual({
        paragraph: train,
        selected: selection ? 1 : null,
        words: ["Er", "stieg", "in", "den", "Zug", "ein"],
      });
      return Response.json(reply(answer));
    });
    expect(calls).toEqual([userURL, routerURL]);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(answer);
    expect(await state()).toMatchObject({ active: null });
  }
});
it.each([
  () => Response.json({ message: "provider unavailable" }, { status: 429 }),
  () => Response.json({ ...reply(demo(word)), status: "incomplete" }),
  () => Response.json({ ...reply(demo(word)), model: "other" }),
  () => Response.json(reply({ terms: [] })),
  () => Response.json(reply({ terms: [demo(word)!.terms[0]], extra: "bad" })),
  () => Response.json(reply("x".repeat(33000))),
  () => {
    throw Error("timeout");
  },
])(
  "PILOT-3 · provider failure is redacted, never retried or refunded",
  async (failure) => {
    const transport = vi.fn(async (url: Parameters<typeof fetch>[0]) =>
      url === userURL ? Response.json({ id: account }) : failure(),
    );
    const result = await pilot(post(), env, db, transport);
    expect(result.status).toBe(503);
    expect(await result.text()).toBe("");
    expect((await pilot(post(), env, db, transport)).status).toBe(429);
    expect(transport.mock.calls.map(([url]) => url)).toEqual([
      userURL,
      routerURL,
      userURL,
    ]);
    expect(await state()).toMatchObject({ reserved_micros: 320000 });
  },
);
