import { guestMode, guestSession } from "./guest.ts";
import {
  qaOwner,
  recoveryTicket,
  schemaRecovery,
  finalOwner,
  finalTicket,
  finalSample,
  finalBudget,
} from "./recovery.ts";
import { qaPassage, qaSelection } from "../src/operatorIdentity.ts";
import { z } from "zod";
import {
  allowance,
  consent,
  request,
  target,
  targetSentence,
  type StreamEvent,
} from "../src/help.ts";
import { planSentenceBatch } from "../src/sentenceBatch.ts";
import {
  credit,
  eligible,
  generate,
  GenerationFailure,
  openSentenceStream,
  routeStatus,
} from "./provider.ts";
import {
  dictionaryStore,
  paragraphCandidates,
  sentenceParagraphCandidates,
  type SentenceCandidates,
} from "./dictionary.ts";
import { authenticatedUser } from "./access.ts";
import { boundedJson, headers, fail } from "./http.ts";
import {
  trackStreamResponse,
  withDatabase,
  type Database,
} from "./database.ts";
const json = (data: unknown, status = 200) =>
  Response.json(data, { headers, status });
const ndjsonHeaders = {
  ...headers,
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "X-Accel-Buffering": "no",
};
const wantsNdjson = (req: Request) =>
  (req.headers.get("accept") ?? "")
    .split(",")
    .some(
      (part) =>
        part.split(";")[0].trim().toLowerCase() === "application/x-ndjson",
    );
function settleResult<T>(promise: Promise<T>) {
  return promise.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
}
type Run = typeof withDatabase;
const state = allowance.extend({ pristine: z.boolean() });
function ledger(db: Database, actor: string, qa = false) {
  return async (
    event: "status" | "reserve" | "failed" | "success",
    id: string | null = null,
    cost: number | null = null,
  ) => {
    const r = await db.query(
      qa
        ? "select lesy_meter.quality_v4($1,$2,$3,$4) as result"
        : "select lesy_meter.lookup($1,$2,$3,$4) as result",
      [actor, event, id, cost === null ? null : String(cost)],
    );
    return state.parse(r.rows[0]?.result);
  };
}

export async function serve(
  req: Request,
  env: NodeJS.ProcessEnv,
  transport: typeof fetch = fetch,
  run: Run = withDatabase,
  identify = authenticatedUser,
) {
  try {
    const url = new URL(req.url);
    const host = env.VERCEL_BRANCH_URL;
    const staging =
      env.VERCEL_ENV === "preview" &&
      env.VERCEL_GIT_COMMIT_REF === "staging" &&
      !!host &&
      /^lesy-git-staging-[a-z0-9-]+\.vercel\.app$/.test(host) &&
      url.origin === "https://" + host;
    const production =
      env.VERCEL_ENV === "production" &&
      env.VERCEL_GIT_COMMIT_REF === "main" &&
      url.origin === "https://lesy-six.vercel.app" &&
      guestMode(env);
    if (env.VERCEL !== "1" || (!staging && !production)) return fail(404);
    const role = production ? "lesy_meter_prod" : "lesy_meter";
    const authUrl = env.SUPABASE_URL,
      publicKey = env.SUPABASE_PUBLISHABLE_KEY,
      key = env.OPENROUTER_API_KEY;
    if (
      !authUrl ||
      !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(authUrl) ||
      !publicKey?.startsWith("sb_publishable_")
    )
      return fail(503);
    const action = req.headers.get("x-lesy-action");
    const guest = guestMode(env);
    if (guest) {
      if (
        url.search ||
        req.headers.has("x-lesy-qa") ||
        (action && action !== "allowance") ||
        !env.LESY_DATABASE_URL ||
        !key
      )
        return fail(403);
      if (req.method === "GET") {
        if (req.headers.get("x-lesy-init") !== "browser") return fail(403);
        return run(
          env.LESY_DATABASE_URL,
          new URL(authUrl).hostname.split(".")[0],
          async (db) => {
            const result = await guestSession(req, db);
            return result instanceof Response ? result : fail(503);
          },
          undefined,
          role,
        );
      }
    }
    const final =
      action === "operator-model" || action === "operator-model-config";
    const finalId = finalOwner(env);
    if (final && !finalId) return fail(403);
    const setting = final ? "password:" + finalId : env.LESY_SMOKE_OPERATOR;
    const password = setting?.startsWith("password:") === true;
    const owner = password ? setting?.slice("password:".length) : setting;
    if (action === "operator-model-config" || action === "operator-config") {
      if (
        req.method !== "GET" ||
        url.search ||
        !(
          env.LESY_SMOKE_OPERATOR === "enroll" ||
          z.uuid().safeParse(owner).success
        )
      )
        return fail(404);
      return json({ authUrl, publicKey, password });
    }
    const recovery =
      req.headers.get("x-lesy-action") === "operator-schema-recovery";
    if (final || recovery || action === "operator-sample") {
      if (
        recovery &&
        (!password || env.LESY_EMAIL_OTP || env.LESY_ROUTE_APPROVAL)
      )
        return fail(403);
      if (
        !owner ||
        !z.uuid().safeParse(owner).success ||
        !key ||
        !env.LESY_DATABASE_URL ||
        url.search ||
        req.method !== "POST" ||
        req.headers.get("origin") !== url.origin ||
        req.headers.get("x-lesy-consent") !==
          (final
            ? "one-model-parasail-zdr"
            : recovery
              ? "one-schema-recovery-parasail-zdr"
              : "one-original-sample-parasail-zdr")
      )
        return fail(403);
      // Some runtimes expose a zero-byte POST as an empty stream.
      if (req.body) {
        for await (const chunk of req.body)
          if (chunk.byteLength) return fail(403);
      }
      const token = /^Bearer (\S{1,8192})$/.exec(
        req.headers.get("authorization") ?? "",
      );
      if (
        !token ||
        (await identify(
          authUrl,
          publicKey,
          token[1],
          transport,
          password ? owner : undefined,
          final,
        )) !== owner
      )
        return fail(403);
      return await run(
        env.LESY_DATABASE_URL,
        new URL(authUrl).hostname.split(".")[0],
        async (db) => {
          const meter = ledger(db, owner);
          const status = await meter("status");
          if (status.pristine === (recovery || final) || status.code !== "ok")
            return fail(409);
          const cap = await credit(key, transport);
          if (
            !(final ? finalBudget(cap) : cap.pristine) ||
            !(await routeStatus(key, transport)).sampleReady
          )
            return fail(503);
          const sample = {
            paragraph: "Er stieg in den Zug ein.",
            selection: { start: 3, end: 8 },
          };
          const candidates = await paragraphCandidates(
            dictionaryStore(env),
            sample,
          );
          // Global permanent ticket. Every deployment and operator shares it.
          const ticket = final
            ? finalTicket
            : recovery
              ? recoveryTicket
              : "5a21a57b-7fd0-4263-a073-85a1d62a223a";
          const reserved = final
            ? await finalSample(db, owner, true)
            : recovery
              ? await schemaRecovery(db, owner, true)
              : (await meter("reserve", ticket)).code === "ok";
          if (!reserved) return fail(409);
          let result;
          try {
            result = await generate(sample, key, transport, candidates);
          } catch (error) {
            console.warn(
              "Lesy operator failure",
              error instanceof GenerationFailure ? error.stage : "unknown",
              error instanceof GenerationFailure
                ? (error.completion ?? null)
                : null,
            );
            await meter("failed", ticket);
            return fail(502);
          }
          const { answer, micros } = result;
          await meter("success", ticket, micros);
          const verb = answer.terms.some(
            (t) =>
              /einsteigen/i.test(t.lemma) &&
              [1, 5].every((id) => t.parts.some((p) => p.id === id)),
          );
          const translation =
            /train/i.test(answer.translation) &&
            /board|got (on|in)|stepped (on|in)/i.test(answer.translation);
          return json({ verb, translation, micros });
        },
      );
    }
    const qa = req.headers.get("x-lesy-qa") === "quality-v4";
    const qaId = qaOwner(env);
    if (qa && (!qaId || !z.uuid().safeParse(qaId).success)) return fail(403);
    const emailReady = env.LESY_EMAIL_OTP === "verified";
    const approved =
      env.LESY_ROUTE_APPROVAL === "parasail-fp8-zdr-only-no-logging-v1";
    if (url.search || (!guest && !qa && !emailReady)) return fail(503);
    if (req.method === "GET")
      return json({ authUrl, publicKey, ...(qa ? { password: true } : {}) });
    if (req.method !== "POST") return fail(405);
    if (
      req.headers.get("origin") !== url.origin ||
      req.headers.get("content-type") !== "application/json" ||
      req.headers.has("content-encoding")
    )
      return fail(403);
    const bearer = /^Bearer (\S{1,8192})$/.exec(
      req.headers.get("authorization") ?? "",
    );
    if (!guest && !bearer) return fail(401);
    const status = req.headers.get("x-lesy-action") === "allowance";
    const wantsStream = !status && wantsNdjson(req);
    const id = req.headers.get("idempotency-key");
    if (
      !status &&
      (req.headers.get("x-lesy-consent") !== consent ||
        !z.uuid().safeParse(id).success)
    )
      return fail(403);
    if (qa && wantsStream) return fail(403);
    if (!env.LESY_DATABASE_URL || !key || (!guest && !qa && !approved))
      return fail(503);
    const identified = guest
      ? null
      : await identify(
          authUrl,
          publicKey,
          bearer![1],
          transport,
          qa ? qaId : undefined,
          qa ? "qa" : false,
        );
    if (qa && identified !== qaId) return fail(403);
    if (!guest && (!z.uuid().safeParse(identified).success || !identified))
      return fail(401);
    const q = await (async () => {
      if (status) return null;
      try {
        const q = request.parse(await boundedJson(req, 8192));
        if (/[\r\n\u2028\u2029]/.test(q.paragraph)) throw Error();
        target(q);
        if (wantsStream) {
          targetSentence(q);
        } else if (q.sentence !== undefined) {
          throw Error();
        }
        return q;
      } catch {
        return null;
      }
    })();
    if (
      qa &&
      !status &&
      (q?.paragraph !== qaPassage.text ||
        q.selection?.start !== qaSelection.start ||
        q.selection.end !== qaSelection.end)
    )
      return fail(403);
    if (!status && !q) return fail(400);
    return await run(
      env.LESY_DATABASE_URL,
      new URL(authUrl).hostname.split(".")[0],
      async (db) => {
        const browser = guest ? await guestSession(req, db) : null;
        if (browser instanceof Response) return browser;
        const actor = browser?.actor ?? identified;
        if (!actor) return fail(401);
        const account = ledger(db, actor, qa);
        const current = await account("status");
        if (status || current.code !== "ok")
          return json(
            { allowance: allowance.parse(current) },
            status ? 200 : 429,
          );
        if (!q || !id) return fail(400);

        const sentencePlan = wantsStream ? targetSentence(q) : null;
        const plannedBatch = sentencePlan
          ? (planSentenceBatch(q.paragraph, sentencePlan.selected)?.sentences ??
            [])
          : [];
        if (sentencePlan && plannedBatch.length === 0) return fail(400);
        const orderedRanges = sentencePlan
          ? [
              sentencePlan.selected,
              ...plannedBatch.filter(
                (range) =>
                  range.start !== sentencePlan.selected.start ||
                  range.end !== sentencePlan.selected.end,
              ),
            ]
          : [];
        const focusWordId = q.selection ? target(q) : null;

        // Parallelize independent read-only preflight checks (credit, route, dictionary).
        const [capRes, routeRes, dictRes] = await Promise.all([
          settleResult(credit(key, transport)),
          settleResult(
            qa || guest || wantsStream
              ? routeStatus(key, transport).then((r) => r.sampleReady)
              : eligible(key, transport),
          ),
          sentencePlan
            ? settleResult(
                sentenceParagraphCandidates(
                  dictionaryStore(env),
                  q,
                  orderedRanges,
                ).then((items) => ({ kind: "stream" as const, items })),
              )
            : settleResult(
                paragraphCandidates(dictionaryStore(env), q).then((items) => ({
                  kind: "legacy" as const,
                  items,
                })),
              ),
        ]);

        if (!capRes.ok) return fail(503);
        const cap = capRes.value;
        if (guest ? cap.remainingMicros < 40000 : !cap.available)
          return json(
            { allowance: { ...allowance.parse(current), code: "shared" } },
            429,
          );
        if (!routeRes.ok || (current.pristine && !cap.pristine) || !routeRes.value)
          return fail(503);
        if (!dictRes.ok) return fail(503);

        if (sentencePlan && dictRes.value.kind === "stream") {
          const orderedCandidates: SentenceCandidates[] = dictRes.value.items;
          if (orderedCandidates.length !== orderedRanges.length) return fail(503);
          if (
            focusWordId !== null &&
            !orderedCandidates[0].candidates.some(
              (item) => item.wordId === focusWordId,
            )
          ) {
            return fail(404);
          }

          const held = browser
            ? state.parse(await browser.reserve(id))
            : await account("reserve", id);
          if (held.code !== "ok")
            return json({ allowance: allowance.parse(held) }, 429);

          const upstreamAbort = new AbortController();
          const onClientAbort = () => upstreamAbort.abort();
          if (req.signal.aborted) {
            upstreamAbort.abort();
            const meter = await account("failed", id);
            return json({ allowance: allowance.parse(meter) }, 502);
          }
          req.signal.addEventListener("abort", onClientAbort, { once: true });

          let opened;
          try {
            opened = await openSentenceStream(
              q,
              orderedCandidates,
              key,
              transport,
              upstreamAbort.signal,
            );
          } catch (error) {
            req.signal.removeEventListener("abort", onClientAbort);
            if (guest) {
              console.warn(
                "Lesy guest failure",
                error instanceof GenerationFailure ? error.stage : "unknown",
              );
            }
            const meter = await account("failed", id);
            if (
              guest &&
              error instanceof GenerationFailure &&
              error.stage === "http-429"
            ) {
              return json(
                { allowance: allowance.parse(meter), providerBusy: true },
                503,
              );
            }
            return json({ allowance: allowance.parse(meter) }, 502);
          }

          const encoder = new TextEncoder();
          let closed = false;
          let settled = false;
          let failedSettlement: Promise<z.infer<typeof allowance> | undefined> | null =
            null;
          let resolveFinished!: () => void;
          const finished = new Promise<void>((resolve) => {
            resolveFinished = resolve;
          });

          const settleFailed = () => {
            if (failedSettlement) return failedSettlement;
            if (settled) return Promise.resolve(undefined);
            settled = true;
            failedSettlement = account("failed", id)
              .then((meter) => allowance.parse(meter))
              .catch(() => undefined);
            return failedSettlement;
          };

          const readable = new ReadableStream<Uint8Array>({
            start(controller) {
              const emit = (event: StreamEvent) => {
                if (closed) return;
                try {
                  controller.enqueue(
                    encoder.encode(JSON.stringify(event) + "\n"),
                  );
                } catch {
                  closed = true;
                }
              };
              const closeStream = () => {
                if (closed) return;
                closed = true;
                try {
                  controller.close();
                } catch {
                  /* Already closed or cancelled. */
                }
              };

              void (async () => {
                try {
                  const { micros } = await opened.consume((item) => {
                    emit({
                      type: "sentence",
                      start: item.start,
                      end: item.end,
                      answer: item.answer,
                    });
                  });
                  if (guest && micros > 40000) {
                    throw new GenerationFailure("cost");
                  }
                  if (upstreamAbort.signal.aborted || closed) {
                    throw new GenerationFailure("aborted");
                  }
                  if (settled) return;
                  settled = true;
                  const result = await account("success", id, micros);
                  if (result.code !== "ok") {
                    emit({ type: "error" });
                    return;
                  }
                  emit({
                    type: "complete",
                    allowance: allowance.parse(result),
                  });
                } catch (error) {
                  if (guest) {
                    console.warn(
                      "Lesy guest failure",
                      error instanceof GenerationFailure
                        ? error.stage
                        : "unknown",
                      ...(error instanceof GenerationFailure && error.textIssue
                        ? [error.textIssue.field, error.textIssue.reason]
                        : []),
                    );
                  }
                  const failedAllowance = await settleFailed();
                  if (!closed && !upstreamAbort.signal.aborted) {
                    const providerBusy =
                      guest &&
                      error instanceof GenerationFailure &&
                      error.stage === "http-429";
                    emit({
                      type: "error",
                      ...(failedAllowance ? { allowance: failedAllowance } : {}),
                      ...(providerBusy ? { providerBusy: true } : {}),
                    });
                  }
                } finally {
                  req.signal.removeEventListener("abort", onClientAbort);
                  closeStream();
                  resolveFinished();
                }
              })();
            },
            async cancel() {
              closed = true;
              upstreamAbort.abort();
              await opened.cancel();
              if (!settled) await settleFailed();
            },
          });

          return trackStreamResponse(
            new Response(readable, { status: 200, headers: ndjsonHeaders }),
            finished,
          );
        }

        if (dictRes.value.kind !== "legacy") return fail(503);
        const dictionary = dictRes.value.items;
        if (
          q.selection &&
          !dictionary.some((item) => item.wordId === focusWordId)
        )
          return fail(404);
        const focused = dictionary.find(
          (item) => item.wordId === focusWordId,
        );
        const providerCandidates =
          qa && focused
            ? dictionary.flatMap((item) => {
                if (item.wordId === focused.wordId) return [item];
                const entries = item.entries.flatMap((entry) => {
                  const senses = entry.senses.filter((sense) =>
                    focused.entries.some(
                      (focusEntry) =>
                        focusEntry.id === entry.id &&
                        focusEntry.senses.some(
                          (focusSense) => focusSense.id === sense.id,
                        ),
                    ),
                  );
                  return senses.length ? [{ ...entry, senses }] : [];
                });
                return entries.length ? [{ ...item, entries }] : [];
              })
            : dictionary;
        const held = browser
          ? state.parse(await browser.reserve(id))
          : await account("reserve", id);
        if (held.code !== "ok")
          return json({ allowance: allowance.parse(held) }, 429);
        let result;
        try {
          result = await generate(q, key, transport, providerCandidates, qa);
          if ((qa && result.micros > 30000) || (guest && result.micros > 40000))
            throw new GenerationFailure("cost");
        } catch (error) {
          if (qa || guest)
            console.warn(
              guest ? "Lesy guest failure" : "Lesy QA failure",
              error instanceof GenerationFailure ? error.stage : "unknown",
            );
          const meter = await account("failed", id);
          if (
            guest &&
            error instanceof GenerationFailure &&
            error.stage === "http-429"
          )
            return json(
              { allowance: allowance.parse(meter), providerBusy: true },
              503,
            );
          return json({ allowance: allowance.parse(meter) }, 502);
        }
        const settled = await account("success", id, result.micros);
        if (settled.code !== "ok") return fail(503);
        return json({
          allowance: allowance.parse(settled),
          answer: result.answer,
        });
      },
      undefined,
      role,
    );
  } catch {
    return fail(503);
  }
}
