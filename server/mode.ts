// Deployment context limits the demo's scope. It proves no user identity.
export function isPreview(env: NodeJS.ProcessEnv) {
  return (
    env.VERCEL === "1" &&
    env.VERCEL_ENV === "preview" &&
    env.VERCEL_GIT_COMMIT_REF === "feat/mobile-reader"
  );
}
export function mode(env: NodeJS.ProcessEnv) {
  if (isPreview(env)) return "preview";
  if (env.VERCEL || env.VERCEL_ENV || env.NODE_ENV === "production")
    return "off";
  return env.LESY_MODE === "demo" ? "demo" : "off";
}
