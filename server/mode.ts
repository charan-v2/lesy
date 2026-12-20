// Deployment context limits access to staging. It proves no user identity.
export function isPreview(env: NodeJS.ProcessEnv) {
  return (
    env.VERCEL === "1" &&
    env.VERCEL_ENV === "preview" &&
    env.VERCEL_GIT_COMMIT_REF === "staging"
  );
}
// Only publish these explicitly public settings. The server checks the time,
// branch and origin again on every request, independent of the browser.
export function practiceConfig(env: NodeJS.ProcessEnv) {
  if (env.LESY_PILOT_APPROVAL !== "practice-only-v1") return null;
  return windowConfig(env, env.LESY_PILOT_START, 30);
}
function windowConfig(
  env: NodeJS.ProcessEnv,
  timestamp: string | undefined,
  minutes: number,
) {
  const host = env.VERCEL_BRANCH_URL;
  const start = Date.parse(timestamp ?? "");
  if (
    !isPreview(env) ||
    !host ||
    !/^[a-z0-9-]+\.vercel\.app$/.test(host) ||
    !Number.isFinite(start) ||
    new Date(start).toISOString() !== timestamp ||
    !env.SUPABASE_URL ||
    !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SUPABASE_URL) ||
    !env.SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_")
  )
    return null;
  return {
    origin: "https://" + host,
    start,
    end: start + minutes * 60 * 1000,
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

// Separate, time-limited gate. Never run both pilots at once.
export function friendsConfig(env: NodeJS.ProcessEnv) {
  if (
    env.LESY_PILOT_APPROVAL ||
    env.LESY_FRIENDS_APPROVAL !== "examples-only-v1"
  )
    return null;
  return windowConfig(env, env.LESY_FRIENDS_START, 24 * 60);
}
export function inFriendsWindow(env: NodeJS.ProcessEnv, req: Request) {
  const config = friendsConfig(env);
  return (
    !!config &&
    new URL(req.url).origin === config.origin &&
    Date.now() >= config.start &&
    Date.now() < config.end
  );
}
