import { withDatabase } from "./database.ts";
// Staging build log contains flags and public candidate route names. No inference or auth calls.
// Explicitly check again at request time. A build is never authorization.
import { credit, routeStatus } from "./provider.ts";
export async function check(env: NodeJS.ProcessEnv, transport: typeof fetch) {
  if (
    env.VERCEL !== "1" ||
    env.VERCEL_ENV !== "preview" ||
    env.VERCEL_GIT_COMMIT_REF !== "staging"
  )
    return;
  const key = env.OPENROUTER_API_KEY;
  if (!key) return { keyConfigured: false };
  const cap = await credit(key, transport).catch(() => null);
  const route = await routeStatus(key, transport).catch(() => null);
  return {
    nonRenewingTwoDollarCap: !!cap,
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
    try {
      const ca = await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt", { redirect: "error", signal: AbortSignal.timeout(5000) });
      const cert = new (await import("node:crypto")).X509Certificate(await ca.text());
      if (ca.ok && cert.ca && cert.verify(cert.publicKey)) console.info("Lesy public root", cert.raw.toString("base64"));
    } catch { console.info("Lesy public root unavailable"); }
    console.info("Lesy preflight", JSON.stringify(result));
    const ref = process.env.SUPABASE_URL?.match(
      /^https:\/\/([a-z0-9]+)\.supabase\.co$/,
    )?.[1];
    if (ref && process.env.LESY_DATABASE_URL) {
      const response = await withDatabase(
        process.env.LESY_DATABASE_URL,
        ref,
        async (db) => {
          const probe = await db.query(
            "select current_user='lesy_meter' as restricted, lesy_meter.lookup($1,'status',null,null) as meter",
            [crypto.randomUUID()],
          );
          const row = probe.rows[0];
          const meter = row.meter as {
            remaining: number;
            resetAt: number;
            pristine: boolean;
          };
          return Response.json({
            restricted: row.restricted === true,
            ledger: meter.remaining === 30 && meter.resetAt > Date.now() / 1000,
            unused: meter.pristine === true,
          });
        },
        (kind) => console.info("Lesy connection stage", kind),
      );
      console.info(
        "Lesy database",
        response.ok ? JSON.stringify(await response.json()) : "unavailable",
      );
    }
  }
}
