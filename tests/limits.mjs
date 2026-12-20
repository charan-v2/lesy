// BETA-3. Disposable local Unix socket only. Never connect to a supplied URL.
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { Client } from "pg";
const dir = await mkdtemp(join(tmpdir(), "lesy-pg-"));
const bin = process.env.PG_BIN;
assert.ok(bin, "Set PG_BIN to the local PostgreSQL bin directory");
const run = (name, ...args) =>
  execFileSync(join(bin, name), ["-D", join(dir, "db"), ...args], {
    env: { PATH: process.env.PATH, LANG: "C" },
    stdio: "pipe",
  });
const clients = [];
let started = false;
try {
  run(
    "initdb",
    "--auth-local=peer",
    "--auth-host=reject",
    "-E",
    "UTF8",
    "--no-locale",
  );
  run(
    "pg_ctl",
    "-l",
    join(dir, "log"),
    "-o",
    "-c listen_addresses='' -k " + dir,
    "-w",
    "start",
  );
  started = true;
  async function connect() {
    const c = new Client({
      host: dir,
      port: 5432,
      database: "postgres",
      user: userInfo().username,
      ssl: false,
    });
    await c.connect();
    clients.push(c);
    return c;
  }
  const admin = await connect();
  await admin.query("create role lesy_friends nologin");
  await admin.query(await readFile("server/friends.sql", "utf8"));
  const a = crypto.randomUUID(),
    b = crypto.randomUUID();
  await admin.query(
    "insert into lesy_beta.pool(enabled,call_limit,ceiling_micros) values(true,5,320000)",
  );
  await admin.query(
    "insert into lesy_beta.testers(account,enabled,call_limit,ceiling_micros) values($1,true,5,320000),($2,true,5,320000)",
    [a, b],
  );
  const workers = await Promise.all(
    Array.from({ length: 8 }, async () => {
      const c = await connect();
      await c.query("set role lesy_friends");
      return c;
    }),
  );
  await assert.rejects(
    workers[0].query("select * from lesy_beta.testers"),
    /permission denied/,
  );
  for (const sameUser of [false, true]) {
    if (sameUser)
      await admin.query(
        "update lesy_beta.pool set ceiling_micros=3200000, charged=0; update lesy_beta.testers set active=null, attempts='{}'",
      );
    await admin.query("begin;select * from lesy_beta.pool for update");
    const pending = workers.map((c, i) =>
      c.query("select lesy_beta.reserve($1,$2) as result", [
        sameUser || i % 2 === 0 ? a : b,
        crypto.randomUUID(),
      ]),
    );
    // Hold all sessions at the same shared lock before letting them race.
    let waiting = 0;
    for (let i = 0; i < 100 && waiting < workers.length; i++) {
      await admin.query("select pg_stat_clear_snapshot()");
      const counts = await admin.query(
        "select count(*)::int as count from pg_stat_activity where wait_event_type='Lock' and query like 'select lesy_beta.reserve%'",
      );
      waiting = counts.rows[0].count;
      if (waiting < workers.length)
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
    await admin.query("commit");
    const results = await Promise.all(pending);
    assert.equal(waiting, workers.length);
    assert.equal(results.filter((r) => r.rows[0].result === "ok").length, 1);
    const totals = await admin.query(
      "select (select charged from lesy_beta.pool) as shared, sum(cardinality(attempts))::int as users from lesy_beta.testers",
    );
    assert.deepEqual(totals.rows, [{ shared: 1, users: 1 }]);
    console.log(
      sameUser ? "Individual" : "Shared",
      waiting,
      "independent contenders, one debit",
    );
  }
} finally {
  await Promise.allSettled(clients.map((c) => c.end()));
  if (started) run("pg_ctl", "-m", "fast", "-w", "stop");
  await rm(dir, { recursive: true, force: true });
}
