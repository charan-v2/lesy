import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { friends } from "../server/friends";
import hosted from "../api/friends";
import { fixtureAnswer } from "../tests/answers";
import { exampleQuery, passages, type Choice } from "./practice";

const account = crypto.randomUUID();
const env = {
  VERCEL: "1",
  VERCEL_ENV: "preview",
  VERCEL_GIT_COMMIT_REF: "staging",
  SUPABASE_URL: "https://fixture.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
  VERCEL_BRANCH_URL: "friends-test.vercel.app",
  LESY_FRIENDS_APPROVAL: "examples-only-v1",
  LESY_FRIENDS_START: new Date(Date.now() - 10000).toISOString(),
  OPENROUTER_API_KEY: "test-only",
};
const origin = "https://" + env.VERCEL_BRANCH_URL;
const userURL = env.SUPABASE_URL + "/auth/v1/user";
const routerURL = "https://openrouter.ai/api/v1/responses";
const identity = {
  id: account,
  email_confirmed_at: new Date().toISOString(),
  is_anonymous: false,
};
const first: Choice = { example: "train", word: 1 };
function post(body: unknown = first, headers: Record<string, string> = {}) {
  return new Request(origin + "/api/friends", {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      "idempotency-key": crypto.randomUUID(),
      "x-lesy-consent": "send-example-to-openrouter",
      authorization: "Bearer test-session",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}
function answer(choice: Choice = first) {
  return Response.json({
    model: "openai/gpt-5.4-mini",
    status: "completed",
    output: [
      {
        type: "message",
        status: "completed",
        role: "assistant",
        content: [
          {
            type: "output_text",
            text: JSON.stringify(fixtureAnswer(exampleQuery(choice)!)),
          },
        ],
      },
    ],
  });
}
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec("create role lesy_friends nologin");
  await db.exec(await readFile("server/friends.sql", "utf8"));
}, 30000);
afterAll(async () => {
  await db.close();
});
beforeEach(async () => {
  await db.exec(
    "truncate lesy_beta.pool,lesy_beta.testers; insert into lesy_beta.pool(enabled,call_limit,ceiling_micros) values(true,12,3840000)",
  );
  await db.query(
    "insert into lesy_beta.testers(account,enabled,call_limit,ceiling_micros) values($1,true,12,3840000)",
    [account],
  );
});
async function state() {
  return (
    await db.query(
      "select charged,active,cardinality(attempts) as user_count from lesy_beta.pool cross join lesy_beta.testers",
    )
  ).rows[0];
}
it("BETA-1 BETA-2 · deployment, window, exact choice and consent precede all calls", async () => {
  const network = vi.fn(async () => Response.error());
  for (const key of Object.keys(env))
    expect((await friends(post(), { ...env, [key]: "" }, db, network)).ok).toBe(
      false,
    );
  for (const req of [
    post(first, { "x-lesy-consent": "send-to-openrouter" }),
    post(first, { origin: "https://other.example" }),
    post(first, { authorization: "", "x-user-id": account }),
    post(first, { "idempotency-key": "" }),
    post({ ...first, paragraph: passages.train }),
    post({ example: "book", word: null }),
    post({ example: "train", word: 3 }),
    post({ example: "banks", word: 6 }),
    post({ example: "price", word: "2" }),
    post({ example: "x".repeat(160), word: 1 }),
  ])
    expect((await friends(req, env, db, network)).ok).toBe(false);
  vi.stubGlobal("fetch", network);
  try {
    for (const overrides of [
      { VERCEL_ENV: "production" },
      { VERCEL_GIT_COMMIT_REF: "other" },
      { VERCEL_BRANCH_URL: "other.vercel.app" },
      { LESY_PILOT_APPROVAL: "practice-only-v1" },
      { LESY_FRIENDS_APPROVAL: "" },
      { LESY_FRIENDS_START: new Date(Date.now() - 86400000).toISOString() },
      { LESY_FRIENDS_START: new Date(Date.now() + 60000).toISOString() },
    ]) {
      for (const [k, v] of Object.entries({
        ...env,
        LESY_PILOT_APPROVAL: "",
        LESY_FRIENDS_DATABASE_URL: "",
        ...overrides,
      }))
        vi.stubEnv(k, v);
      expect((await hosted.fetch(post())).status).toBe(404);
    }
    vi.stubEnv("LESY_FRIENDS_START", env.LESY_FRIENDS_START);
    expect((await hosted.fetch(post())).status).toBe(503);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
  expect(network).not.toHaveBeenCalled();
});
it("BETA-3 · unknown, unconfirmed, anonymous, revoked or missing storage never spends", async () => {
  for (const user of [
    { ...identity, id: crypto.randomUUID() },
    { ...identity, email_confirmed_at: null },
    { ...identity, is_anonymous: true },
  ]) {
    const network = vi.fn(async () => Response.json(user));
    expect(
      (await friends(post(first, { "x-user-id": account }), env, db, network))
        .status,
    ).toBe(403);
    expect(network).toHaveBeenCalledTimes(1);
  }
  const network = vi.fn(async () => Response.json(identity));
  await db.exec("update lesy_beta.testers set enabled=false");
  expect((await friends(post(), env, db, network)).status).toBe(403);
  expect(
    (
      await friends(
        post(),
        env,
        {
          query: async () => {
            throw Error();
          },
        },
        network,
      )
    ).status,
  ).toBe(503);
  expect(network).toHaveBeenCalledTimes(2);
  expect(await state()).toMatchObject({ charged: 0, user_count: 0 });
});
it.each(["pool", "testers"])(
  "BETA-3 BETA-4 · revoke %s in flight, suppress the result and keep both debits",
  async (table) => {
    const network = vi.fn(async (url: Parameters<typeof fetch>[0]) => {
      if (url === userURL) return Response.json(identity);
      await db.exec("update lesy_beta." + table + " set enabled=false");
      return answer();
    });
    const result = await friends(post(), env, db, network);
    expect(result.status).toBe(403);
    expect(await result.text()).toBe("");
    expect((await friends(post(), env, db, network)).ok).toBe(false);
    expect(network.mock.calls.map(([url]) => url)).toEqual([
      userURL,
      routerURL,
      userURL,
    ]);
    expect(await state()).toEqual({ charged: 1, user_count: 1, active: null });
  },
);
it.each([
  "pool set call_limit=1",
  "testers set call_limit=1",
  "pool set ceiling_micros=639999",
  "testers set ceiling_micros=639999",
])("BETA-3 · replay and new attempts stop after %s", async (setting) => {
  await db.exec("update lesy_beta." + setting);
  const network = vi.fn(async (url: Parameters<typeof fetch>[0]) =>
    url === userURL ? Response.json(identity) : answer(),
  );
  const req = post();
  expect((await friends(req.clone(), env, db, network)).status).toBe(200);
  expect((await friends(req, env, db, network)).status).toBe(409);
  expect((await friends(post(), env, db, network)).status).toBe(429);
  expect(network.mock.calls.map(([url]) => url)).toEqual([
    userURL,
    routerURL,
    userURL,
    userURL,
  ]);
  expect(await state()).toEqual({ charged: 1, user_count: 1, active: null });
});
it("BETA-4 · mismatched occurrence never delivered or automatically retried", async () => {
  const network = vi.fn(async (url: Parameters<typeof fetch>[0]) =>
    url === userURL
      ? Response.json(identity)
      : answer({ example: "banks", word: 1 }),
  );
  const req = post({ example: "banks", word: 5 });
  const result = await friends(req, env, db, network);
  expect(result.status).toBe(503);
  expect(await result.text()).toBe("");
  expect((await friends(post(), env, db, network)).status).toBe(409);
  expect(network.mock.calls.map(([url]) => url)).toEqual([
    userURL,
    routerURL,
    userURL,
  ]);
  expect(await state()).toEqual({
    charged: 1,
    user_count: 1,
    active: req.headers.get("idempotency-key"),
  });
});
it("BETA-5 · same-content transport fixtures preserve context, progressive hints and exact occurrences", async () => {
  let count = 0;
  async function submit(choice: Choice) {
    const req = post(choice);
    count++;
    const res = await friends(req, env, db, async (url, init) => {
      if (url === userURL) return Response.json(identity);
      expect(url).toBe(routerURL);
      expect(await state()).toEqual({
        charged: count,
        user_count: count,
        active: req.headers.get("idempotency-key"),
      });
      const paragraph = passages[choice.example];
      expect(JSON.parse(JSON.parse(String(init?.body)).input)).toEqual({
        paragraph,
        selected: choice.word,
        words: paragraph.slice(0, -1).split(" "),
      });
      return answer(choice);
    });
    expect(res.status).toBe(200);
    return res.json();
  }
  for (const word of [1, 5]) {
    expect((await submit({ example: "train", word })).terms).toMatchObject([
      { lemma: "einsteigen", parts: [{ id: 1 }, { id: 5 }] },
    ]);
  }
  expect((await submit({ example: "price", word: 2 })).terms).toMatchObject([
    { lemma: "steigen", parts: [{ id: 2 }] },
  ]);
  for (const [word, english] of [
    [1, "bench"],
    [5, "bank"],
  ] as const)
    expect((await submit({ example: "banks", word })).terms).toMatchObject([
      { english, parts: [{ id: word }] },
    ]);
  for (const [example, translation] of [
    ["train", "He got on the train."],
    ["price", "The price rose by one percent."],
    ["banks", "The bench stood in front of the bank."],
  ] as const) {
    const result = await submit({ example, word: null });
    expect(result.terms.length).toBeGreaterThan(0);
    expect(result.hint).not.toEqual(result.strongerHint);
    expect(result.translation).toEqual(translation);
  }
});
