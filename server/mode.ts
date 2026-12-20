// Deployment context limits the demo's scope. It proves no user identity.
export function isPreview(env: NodeJS.ProcessEnv) {
  return (
    env.VERCEL === "1" &&
    env.VERCEL_ENV === "preview" &&
    env.VERCEL_GIT_COMMIT_REF === "staging"
  );
}
export function mode(env: NodeJS.ProcessEnv) {
  if (isPreview(env)) return "preview";
  if (env.VERCEL || env.VERCEL_ENV || env.NODE_ENV === "production")
    return "off";
  return env.LESY_MODE === "demo" ? "demo" : "off";
}

// Only publish these explicitly public settings. The server checks the time,
// branch and origin again on every request, independent of the browser.
export function practiceConfig(env: NodeJS.ProcessEnv) {
  const host = env.VERCEL_BRANCH_URL;
  const start = Date.parse(env.LESY_PILOT_START ?? "");
  if (
    !isPreview(env) ||
    env.LESY_PILOT_APPROVAL !== "practice-only-v1" ||
    !host ||
    !/^[a-z0-9-]+\.vercel\.app$/.test(host) ||
    !Number.isFinite(start) ||
    new Date(start).toISOString() !== env.LESY_PILOT_START ||
    !env.SUPABASE_URL ||
    !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SUPABASE_URL) ||
    !env.SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_")
  )
    return null;
  return {
    origin: "https://" + host,
    start,
    end: start + 30 * 60 * 1000,
    authUrl: env.SUPABASE_URL,
    publicKey: env.SUPABASE_PUBLISHABLE_KEY,
  };
}
export function inWindow(env: NodeJS.ProcessEnv, req: Request) {
  const config = practiceConfig(env);
  const now = Date.now();
  return (
    !!config &&
    new URL(req.url).origin === config.origin &&
    now >= config.start &&
    now < config.end
  );
}
