import { qaEmail, testEmail, finalEmail } from "../src/operatorIdentity.ts";
import { AuthClient } from "@supabase/auth-js";
export async function authenticatedUser(
  url: string,
  publicKey: string,
  token: string,
  transport: typeof fetch,
  passwordOperator?: string,
  final: boolean | "qa" = false,
) {
  const auth = new AuthClient({
    url: url + "/auth/v1",
    headers: { apikey: publicKey },
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
    fetch: (url, init) =>
      transport(url, {
        ...init,
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      }),
  });
  const { data, error } = await auth.getUser(token);

  if (error || !data.user?.email_confirmed_at || data.user.is_anonymous)
    return null;
  if (
    passwordOperator !== undefined &&
    (data.user.id !== passwordOperator ||
      data.user.email !==
        (final === "qa" ? qaEmail : final ? finalEmail : testEmail))
  )
    return null;
  const method = passwordOperator === undefined ? "otp" : "password";
  const claims = await auth.getClaims(token);
  if (
    claims.error ||
    claims.data?.claims.sub !== data.user.id ||
    !claims.data.claims.amr?.some(
      (a) => (typeof a === "string" ? a : a.method) === method,
    )
  )
    return null;
  return data.user.id;
}
