import { guestMode } from "./guest.ts";
import {
  qaOwner,
  schemaRecovery,
  finalOwner,
  finalSample,
  finalBudget,
} from "./recovery.ts";
import { withDatabase } from "./database.ts";
// Staging build log contains flags and public candidate route names. No inference or auth calls.
// Explicitly check again at request time. A build is never authorization.
import { credit, routeStatus } from "./provider.ts";
export async function check(env: NodeJS.ProcessEnv, transport: typeof fetch) {
  if (
    env.VERCEL !== "1" ||
    !(
      (env.VERCEL_ENV === "preview" &&
        env.VERCEL_GIT_COMMIT_REF === "staging") ||
      (env.VERCEL_ENV === "production" &&
        env.VERCEL_GIT_COMMIT_REF === "main" &&
        guestMode(env))
    )
  )
    return;
  const key = env.OPENROUTER_API_KEY;
  if (!key) return { keyConfigured: false };
  const cap = await credit(key, transport).catch(() => null);
  const route = await routeStatus(key, transport).catch(() => null);
  return {
    enrollmentOnly:
      !env.LESY_QA_OPERATOR_UUID &&
      !env.LESY_FINAL_OPERATOR_UUID &&
      !env.LESY_MODEL_OPERATOR_UUID &&
      env.LESY_SMOKE_OPERATOR === "enroll" &&
      !env.LESY_EMAIL_OTP &&
      !env.LESY_ROUTE_APPROVAL,
    finalBudgetReady: !!cap && finalBudget(cap),
    nonRenewingTwoDollarCap: !!cap,
    keyRemainingMicros: cap?.remainingMicros ?? null,
    keyUsageMicros: cap?.usageMicros ?? null,
    unusedTwoDollars: cap?.pristine === true,
    eligibleNoSafetyRetention: route?.eligible === true,
    alternatives: route?.alternatives ?? [],
    sampleReady: route?.sampleReady === true,
    listed: route?.listed === true,
    safetyAffirmed: route?.safetyAffirmed === true,
    safetyExcluded: route?.safetyExcluded === true,
    routeMetadataReadable: route !== null,
  };
}
if (import.meta.main) {
  const result = await check(process.env, fetch);
  if (result) {
    console.info("Lesy preflight", JSON.stringify(result));
    const ref = process.env.SUPABASE_URL?.match(
      /^https:\/\/([a-z0-9]+)\.supabase\.co$/,
    )?.[1];
    if (ref && process.env.LESY_DATABASE_URL) {
      const role =
        process.env.VERCEL_ENV === "production"
          ? "lesy_meter_prod"
          : "lesy_meter";
      const response = await withDatabase(
        process.env.LESY_DATABASE_URL,
        ref,
        async (db) => {
          const probe = await db.query(
            "select current_user=$2 as restricted, lesy_meter.lookup($1,'status',null,null) as meter",
            [crypto.randomUUID(), role],
          );
          const row = probe.rows[0];
          const meter = row.meter as {
            remaining: number;
            resetAt: number;
            pristine: boolean;
          };
          const operator = /^password:([0-9a-f-]{36})$/.exec(
            process.env.LESY_SMOKE_OPERATOR ?? "",
          )?.[1];
          const recoveryReady =
            !!operator &&
            !process.env.LESY_EMAIL_OTP &&
            !process.env.LESY_ROUTE_APPROVAL &&
            (await schemaRecovery(db, operator, false));
          const id = finalOwner(process.env);
          const finalReady =
            !!id &&
            result.sampleReady === true &&
            result.keyUsageMicros === 2454 &&
            result.finalBudgetReady === true &&
            (await finalSample(db, id, false));
          const qa = qaOwner(process.env);
          const qualityV4Ready =
            !!qa &&
            result.sampleReady === true &&
            (result.keyRemainingMicros ?? 0) >= 320000 &&
            (
              await db.query(
                "select lesy_meter.quality_v4($1,'status',null,null)->>'code' as code",
                [qa],
              )
            ).rows[0]?.code === "ok";
          return Response.json({
            guestReady:
              guestMode(process.env) &&
              result.sampleReady === true &&
              result.nonRenewingTwoDollarCap === true &&
              (
                await db.query(
                  "select length(lesy_meter.network_key())>=64 as ready",
                  [],
                )
              ).rows[0]?.ready === true,
            qualityV4Ready,
            finalReady,
            recoveryReady,
            restricted: row.restricted === true,
            ledger: meter.remaining === 30 && meter.resetAt > Date.now() / 1000,
            unused: meter.pristine === true,
          });
        },
        (kind) => console.info("Lesy connection stage", kind),
        role,
      );
      console.info(
        "Lesy database",
        response.ok ? JSON.stringify(await response.json()) : "unavailable",
      );
    }
  }
}
