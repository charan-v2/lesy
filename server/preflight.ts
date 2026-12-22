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
  if (result) console.info("Lesy preflight", JSON.stringify(result));
}
