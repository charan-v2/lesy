// AI-6. Disposable local Unix socket only. Never connect to a supplied URL.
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
  await admin.query(await readFile("server/meter.sql", "utf8"));
  const workers = await Promise.all(Array.from({ length: 8 }, connect));
  await Promise.all(workers.map((c) => c.query("set role lesy_meter")));
  const actor = crypto.randomUUID();
  const call = async (c, user, event, id = null, cost = null) =>
    (
      await c.query("select lesy_meter.lookup($1,$2,$3,$4) as r", [
        user,
        event,
        id,
        cost,
      ])
    ).rows[0].r;
  await admin.query(
    "create role anon; create role authenticated; create role service_role",
  );
  const first = workers[0];
  await admin.query(await readFile("server/guest.sql", "utf8"));
  await admin.query(await readFile("server/guest-production.sql", "utf8"));
  const production = await connect();
  await production.query("set role lesy_meter_prod");
  assert.equal(
    (await production.query("select length(lesy_meter.network_key()) as n"))
      .rows[0].n,
    72,
  );
  assert.equal(
    (await call(production, crypto.randomUUID(), "status")).remaining,
    30,
  );
  await assert.rejects(
    production.query("select * from lesy_meter.pool"),
    /permission denied/,
  );
  console.log("AI-31 production role has guest functions but no table access");
  const net = "a".repeat(64);
  const guest = async (c, hash, action, id = null) =>
    (
      await c.query("select lesy_meter.guest($1,$2,$3,$4) as g", [
        hash,
        net,
        action,
        id,
      ])
    ).rows[0].g;
  assert.equal(
    (await first.query("select length(lesy_meter.network_key()) as n")).rows[0]
      .n,
    72,
  );
  const hashes = Array.from({ length: 20 }, (_, i) =>
    i.toString(16).padStart(64, "0"),
  );
  const guests = [];
  for (const h of hashes) guests.push((await guest(first, h, "issue")).actor);
  assert.equal((await guest(first, "e".repeat(64), "issue")).limited, true);
  assert.equal((await guest(first, "e".repeat(64), "check")).actor, null);
  const firstId = crypto.randomUUID();
  const raceGuest = await Promise.all(
    workers.map((c) => guest(c, hashes[0], "reserve", firstId)),
  );
  assert.equal(raceGuest.filter((r) => r.code === "ok").length, 1);
  await call(first, guests[0], "success", firstId, 100);
  for (let i = 1; i < 60; i++) {
    const n = Math.floor(i / 30),
      id = crypto.randomUUID();
    assert.equal((await guest(first, hashes[n], "reserve", id)).code, "ok");
    await call(first, guests[n], "success", id, 100);
    if (i === 29)
      assert.equal(
        (await guest(first, hashes[0], "reserve", crypto.randomUUID())).code,
        "personal",
      );
  }
  assert.equal(
    (await guest(first, hashes[2], "reserve", crypto.randomUUID())).code,
    "network",
  );
  await admin.query(
    "update lesy_meter.networks set expires=now()-interval '1 second'",
  );
  assert.equal(
    (await guest(first, hashes[2], "reserve", firstId)).code,
    "duplicate",
  );
  const spent = async () =>
    (await admin.query("select micros from lesy_meter.pool")).rows[0].micros;
  const previous = crypto.randomUUID();
  const before = await spent();
  await guest(first, hashes[2], "reserve", previous);
  await admin.query(await readFile("server/guest-price.sql", "utf8"));
  await call(first, guests[2], "failed", previous);
  assert.equal(await spent(), before + 320000);
  const next = crypto.randomUUID();
  await guest(first, hashes[2], "reserve", next);
  assert.equal(await spent(), before + 350000);
  await admin.query(await readFile("server/parasail-price.sql", "utf8"));
  await call(first, guests[2], "failed", next);
  assert.equal(await spent(), before + 350000);
  const switched = crypto.randomUUID();
  await guest(first, hashes[2], "reserve", switched);
  assert.equal(await spent(), before + 390000);
  await call(first, guests[2], "success", switched, 500);
  assert.equal(await spent(), before + 350500);
  await admin.query("update lesy_meter.pool set micros=1980411");
  assert.equal(
    (await guest(first, hashes[2], "reserve", crypto.randomUUID())).code,
    "shared",
  );
  await admin.query(
    "update lesy_meter.browsers set expires=now()-interval '1 second'",
  );
  assert.equal((await guest(first, hashes[0], "check")).actor, null);
  // Clear only this disposable Unix-socket fixture before historical tests.
  await admin.query(
    "truncate lesy_meter.attempts;update lesy_meter.pool set micros=0",
  );
  console.log(
    "AI-21 guest race, quota, network limits, expiry and replay passed",
  );
  await assert.rejects(first.query("select * from lesy_meter.pool"));
  const ticket = "5a21a57b-7fd0-4263-a073-85a1d62a223a";
  const recovery = "c647fbec-a637-427b-9bb0-459ba4bbacea";
  const operator = crypto.randomUUID();
  await admin.query(
    (await readFile("server/recovery.sql", "utf8")).replaceAll(
      "__OPERATOR_UUID__",
      operator,
    ),
  );
  const recover = async (c, user = operator, id = recovery, reserve = true) =>
    (
      await c.query("select lesy_meter.schema_recovery($1,$2,$3) as ok", [
        user,
        id,
        reserve,
      ])
    ).rows[0].ok;
  assert.equal(await recover(first), false);
  assert.equal((await call(first, actor, "reserve", ticket)).code, "ok");
  assert.equal(await recover(first), false);
  assert.equal((await call(first, actor, "failed", ticket)).remaining, 30);
  assert.equal((await call(first, actor, "reserve", ticket)).code, "duplicate");
  await assert.rejects(call(first, actor, "success", ticket, 1));
  assert.equal(await spent(), 320000);
  assert.equal(await recover(first, actor), false);
  assert.equal(await recover(first, operator, crypto.randomUUID()), false);
  await admin.query("update lesy_meter.pool set micros=1800000");
  assert.equal(await recover(first), false);
  await admin.query("update lesy_meter.pool set micros=320000");
  await admin.query("update lesy_meter.attempts set state='success'");
  assert.equal(await recover(first), false);
  await admin.query("update lesy_meter.attempts set state='failed'");
  assert.equal(await recover(first, operator, recovery, false), true);
  assert.equal(await spent(), 320000);
  const winners = await Promise.all(workers.map((c) => recover(c)));
  assert.equal(winners.filter(Boolean).length, 1);
  assert.equal(await spent(), 640000);
  assert.equal(await recover(first), false);
  await admin.query(
    "create schema auth; create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, is_anonymous boolean, deleted_at timestamptz, created_at timestamptz)",
  );
  const fresh = crypto.randomUUID();
  await admin.query(
    (await readFile("server/final-sample.sql", "utf8")).replace(
      "__FINAL_UUID__",
      fresh,
    ),
  );
  const last = "20f5adb0-a868-4a47-a7dc-b8eb7dcad65b";
  const final = async (c, user = fresh, id = last, reserve = true) =>
    (
      await c.query("select lesy_meter.final_sample($1,$2,$3) as ok", [
        user,
        id,
        reserve,
      ])
    ).rows[0].ok;
  await admin.query(
    "insert into auth.users values($1,'lesy-smoke-final@example.invalid',now(),false,null,now())",
    [fresh],
  );
  assert.equal(await final(first), false);
  await call(first, operator, "failed", recovery);
  assert.equal(await recover(first), false);
  assert.equal(await spent(), 640000);
  assert.equal(
    (
      await admin.query(
        "select count(*)::int as n from lesy_meter.attempts where state='failed' and micros=320000",
      )
    ).rows[0].n,
    2,
  );
  console.log(
    "AI-11 passed: 8 contenders, one reservation, original hold retained, replay denied",
  );
  assert.equal(await final(first, operator), false);
  assert.equal(await final(first, crypto.randomUUID()), false);
  assert.equal(await final(first, fresh, recovery), false);
  await admin.query("update lesy_meter.pool set micros=1800000");
  assert.equal(await final(first), false);
  await admin.query("update lesy_meter.pool set micros=640000");
  await admin.query(
    "update lesy_meter.attempts set state='success' where id=$1",
    [ticket],
  );
  assert.equal(await final(first), false);
  await admin.query(
    "update lesy_meter.attempts set state='failed' where id=$1",
    [ticket],
  );
  assert.equal(await final(first, fresh, last, false), true);
  assert.equal(await spent(), 640000);
  const grants = await Promise.all(workers.map((c) => final(c)));
  assert.equal(grants.filter(Boolean).length, 1);
  assert.equal(await spent(), 960000);
  assert.equal(await final(first), false);
  await call(first, fresh, "failed", last);
  assert.equal(await final(first), false);
  assert.equal(await spent(), 960000);
  console.log(
    "AI-13 passed: one of eight, both prior holds preserved, no repeat",
  );
  await admin.query(await readFile("server/model-sample.sql", "utf8"));
  const modelActor = crypto.randomUUID(),
    modelTicket = "101115cf-8ec5-46e9-93aa-41496a7ca7d7";
  const permit = async (
    c,
    user = modelActor,
    id = modelTicket,
    reserve = true,
  ) =>
    (
      await c.query("select lesy_meter.model_sample($1,$2,$3) as ok", [
        user,
        id,
        reserve,
      ])
    ).rows[0].ok;
  assert.equal(await permit(first), false);
  await admin.query(
    "insert into auth.users values($1,'lesy-model@example.invalid',now(),false,null,now())",
    [modelActor],
  );
  assert.equal(await permit(first, fresh), false);
  assert.equal(await permit(first, modelActor, last), false);
  await admin.query("update lesy_meter.pool set micros=1800000");
  assert.equal(await permit(first), false);
  await admin.query("update lesy_meter.pool set micros=960000");
  await admin.query(
    "update lesy_meter.attempts set state='success' where id=$1",
    [last],
  );
  assert.equal(await permit(first), false);
  await admin.query(
    "update lesy_meter.attempts set state='failed' where id=$1",
    [last],
  );
  assert.equal(await permit(first, modelActor, modelTicket, false), true);
  assert.equal(await spent(), 960000);
  assert.equal(
    (await Promise.all(workers.map((c) => permit(c)))).filter(Boolean).length,
    1,
  );
  await call(first, modelActor, "failed", modelTicket);
  assert.equal(await permit(first), false);
  assert.equal(await spent(), 1280000);
  console.log("AI-14 passed: three prior holds, one of eight, no replay");
  const qaUser = crypto.randomUUID();
  await admin.query(
    "insert into auth.users values($1,'qa@example.invalid',now(),false,null,now())",
    [qaUser],
  );
  await admin.query(
    (await readFile("server/qa.sql", "utf8"))
      .replace("__QA_UUID__", qaUser)
      .replace("__QA_EMAIL__", "qa@example.invalid"),
  );
  const qa = async (
    c,
    event = "reserve",
    id = crypto.randomUUID(),
    cost = null,
    user = qaUser,
  ) =>
    (
      await c.query("select lesy_meter.qa($1,$2,$3,$4) as q", [
        user,
        event,
        id,
        cost,
      ])
    ).rows[0].q;
  await assert.rejects(qa(first, "status", null, null, modelActor));
  await admin.query("update lesy_meter.pool set micros=1999999");
  assert.equal((await qa(first)).code, "shared");
  await admin.query("update lesy_meter.pool set micros=1280000");
  const qaIds = workers.map(() => crypto.randomUUID());
  const raceQA = await Promise.all(
    workers.map((c, i) => qa(c, "reserve", qaIds[i])),
  );
  assert.equal(raceQA.filter((r) => r.code === "ok").length, 1);
  const winning = qaIds[raceQA.findIndex((r) => r.code === "ok")];
  assert.equal(await spent(), 1310000);
  assert.equal((await qa(first, "failed", winning)).remaining, 30);
  assert.equal((await qa(first, "reserve", winning)).code, "duplicate");
  await assert.rejects(qa(first, "success", winning, 100));
  await admin.query(await readFile("server/quality.sql", "utf8"));
  const quality = async (
    c,
    event = "reserve",
    id = crypto.randomUUID(),
    cost = null,
  ) =>
    (
      await c.query("select lesy_meter.quality_v2($1,$2,$3,$4) as q", [
        qaUser,
        event,
        id,
        cost,
      ])
    ).rows[0].q;
  assert.equal((await quality(first)).code, "shared");
  await admin.query(await readFile("server/quality-v3.sql", "utf8"));
  await admin.query(await readFile("server/quality-v4.sql", "utf8"));
  const lastCheck = async (event = "reserve", cost = null) =>
    (
      await first.query("select lesy_meter.quality_v4($1,$2,$3,$4) as q", [
        qaUser,
        event,
        crypto.randomUUID(),
        cost,
      ])
    ).rows[0].q;
  const revised = async (event = "reserve", cost = null) =>
    (
      await first.query("select lesy_meter.quality_v3($1,$2,$3,$4) as q", [
        qaUser,
        event,
        crypto.randomUUID(),
        cost,
      ])
    ).rows[0].q;
  assert.equal((await revised()).code, "shared");
  const second = crypto.randomUUID();
  await first.query("begin");
  assert.equal((await qa(first, "reserve", second)).code, "ok");
  await qa(first, "success", second, 77);
  assert.equal((await quality(first, "status")).remaining, 29);
  assert.equal((await qa(first)).code, "shared");
  await first.query("savepoint consent");
  assert.equal((await quality(first)).code, "ok");
  await quality(first, "failed");
  assert.equal((await quality(first)).code, "shared");
  assert.equal((await revised("status")).remaining, 29);
  await first.query("savepoint revised");
  assert.equal((await revised()).code, "ok");
  assert.equal((await revised()).code, "shared");
  await revised("failed");
  assert.equal((await lastCheck()).code, "shared");
  assert.equal((await revised()).code, "shared");
  await first.query("rollback to revised");
  assert.equal((await revised()).code, "ok");
  assert.equal((await revised("success", 123)).remaining, 28);
  assert.equal((await revised()).code, "shared");
  assert.equal((await lastCheck("status")).remaining, 28);
  await first.query("savepoint fifthcheck");
  assert.equal((await lastCheck()).code, "ok");
  assert.equal((await lastCheck()).code, "shared");
  await lastCheck("failed");
  assert.equal((await lastCheck()).code, "shared");
  await first.query("rollback to fifthcheck");
  assert.equal((await lastCheck()).code, "ok");
  assert.equal((await lastCheck("success", 250)).remaining, 27);
  assert.equal((await lastCheck()).code, "shared");
  console.log("AI-20 passed: only fifth ticket after v3 success, no replay");
  await first.query("rollback to consent");
  assert.equal((await quality(first)).code, "ok");
  assert.equal((await quality(first)).code, "shared");
  assert.equal((await quality(first, "success", null, 120)).remaining, 28);
  assert.equal((await quality(first, "status")).code, "shared");
  assert.equal((await revised()).code, "shared");
  assert.equal((await qa(first)).code, "shared");
  console.log(
    "AI-18 passed: one quality ticket, no replay after failure or success, original gate closed",
  );
  await first.query("rollback");
  for (let i = 0; i < 3; i++) {
    const id = crypto.randomUUID();
    assert.equal((await qa(first, "reserve", id)).code, "ok");
    await qa(first, "failed", id);
  }
  await first.query("begin");
  const fifth = crypto.randomUUID();
  assert.equal((await qa(first, "reserve", fifth)).code, "ok");
  await qa(first, "failed", fifth);
  assert.equal((await qa(first)).code, "shared");
  await first.query("rollback");
  assert.equal((await qa(first, "reserve", fifth)).code, "ok");
  assert.equal((await qa(first, "success", fifth, 153)).remaining, 29);
  assert.equal((await qa(first)).code, "shared");
  assert.equal(await spent(), 1400153);
  console.log(
    "AI-16 passed: four intact holds, five attempts max, concurrent winner, replay denial, exact settlement",
  );
  for (let n = 0; n < 29; n++) {
    const id = crypto.randomUUID();
    assert.equal((await call(first, actor, "reserve", id)).code, "ok");
    assert.equal(
      (await call(first, actor, "success", id, 1000)).remaining,
      29 - n,
    );
  }
  const ids = workers.map(() => crypto.randomUUID());
  const race = async (shared) =>
    Promise.all(
      workers.map((c, i) =>
        call(c, shared ? crypto.randomUUID() : actor, "reserve", ids[i]),
      ),
    );
  const attempts = await race(false);
  assert.equal(attempts.filter((a) => a.code === "busy").length, 7);
  const ok = attempts.findIndex((a) => a.code === "ok");
  assert.equal(
    (await call(first, actor, "success", ids[ok], 1000)).remaining,
    0,
  );
  assert.equal(
    (await call(first, actor, "reserve", crypto.randomUUID())).code,
    "personal",
  );
  await admin.query(
    "update lesy_meter.attempts set day=day-1 where state='success'",
  );
  assert.equal((await call(first, actor, "status")).remaining, 30);
  await admin.query("update lesy_meter.pool set micros=1680000");
  ids[ok] = crypto.randomUUID();
  const pool = await race(true);
  assert.equal(pool.filter((a) => a.code === "shared").length, 7);
  assert.equal(await spent(), 2000000);
  await admin.query(
    "update lesy_meter.attempts set started=now()-interval '5 minutes' where state='pending'",
  );
  const interrupted = (
    await admin.query(
      "select account,id from lesy_meter.attempts where state='pending'",
    )
  ).rows[0];
  assert.equal(
    (await call(first, interrupted.account, "status")).code,
    "shared",
  );
  await assert.rejects(
    call(first, interrupted.account, "success", interrupted.id, 1000),
  );
  assert.equal(await spent(), 2000000);
  for (const [date, hours] of [
    ["2026-03-29", 23],
    ["2026-10-25", 25],
  ]) {
    const source = (
      await admin.query(
        "select pg_get_functiondef('lesy_meter.lookup'::regproc) as s",
      )
    ).rows[0].s;
    await admin.query(
      source.replace(
        /stamp := .*?;/,
        "stamp := '" + date + " 00:00 Europe/Berlin'::timestamptz;",
      ),
    );
    const { resetAt } = await call(first, actor, "status");
    const start =
      Date.parse(date + "T00:00:00" + (hours === 23 ? "+01:00" : "+02:00")) /
      1000;
    assert.equal(resetAt - start, hours * 3600);
  }
  console.log(
    "AI-6 passed: restricted role, failed and stale charges, replay, 8 concurrent sessions, daily and shared limits, 23/25 hour days",
  );
  const audit = await readFile("server/settle-recovery.sql", "utf8");
  await admin.query(`truncate lesy_meter.attempts cascade;
    update lesy_meter.pool set micros=1980411;
    insert into lesy_meter.attempts
      select gen_random_uuid(),gen_random_uuid(),'2026-12-23',current_date,'failed',276735+(n=1)::int from generate_series(1,6) as t(n);
    insert into lesy_meter.attempts values ('${recovery}',gen_random_uuid(),'2026-12-22 18:37:39.738617Z',current_date,'pending',320000)`);
  await assert.rejects(admin.query(audit));
  await admin.query(
    "update lesy_meter.attempts set state='failed' where id=$1",
    [recovery],
  );
  await assert.rejects(
    admin.query(audit.replace("18:37:39.738617", "18:37:39.738616")),
  );
  await assert.rejects(first.query(audit));
  await admin.query("update lesy_meter.pool set micros=1980410");
  await assert.rejects(admin.query(audit));
  await admin.query("update lesy_meter.pool set micros=1980411");

  await admin.query(audit);
  await assert.rejects(admin.query(audit));
  await assert.rejects(first.query("select * from lesy_meter.adjustments"));
  assert.equal(await spent(), 1662865);
  assert.equal(
    (
      await admin.query("select micros from lesy_meter.attempts where id=$1", [
        recovery,
      ])
    ).rows[0].micros,
    320000,
  );
  assert.equal(
    (await admin.query("select credited from lesy_meter.adjustments")).rows[0]
      .credited,
    317546,
  );
  console.log(
    "AI-24 verified one credit, original unchanged, no runtime access or replay",
  );
} finally {
  await Promise.allSettled(clients.map((c) => c.end()));
  if (started) run("pg_ctl", "-m", "fast", "-w", "stop");
  await rm(dir, { recursive: true, force: true });
}
