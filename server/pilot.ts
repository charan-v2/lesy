import { AuthClient } from "@supabase/auth-js";
import { z } from "zod";
import { train } from "../src/practice.ts";
import { inWindow } from "./mode.ts";
import { fail, headers, selection } from "./selection.ts";
import { openRouter } from "./provider.ts";
import { reservations, type Database } from "./reservations.ts";

const settings = z.object({
  LESY_PILOT_USER_ID: z.uuid(),
  SUPABASE_URL: z.string().regex(/^https:\/\/[a-z0-9]+\.supabase\.co$/),
  SUPABASE_PUBLISHABLE_KEY: z.string().trim().min(1),
  OPENROUTER_API_KEY: z.string().trim().min(1),
});

// The practice pilot accepts one original sentence, even from a modified client.
export async function pilot(
  req: Request,
  env: NodeJS.ProcessEnv,
  db: Database | undefined,
  transport: typeof fetch,
) {
  if (!inWindow(env, req)) return fail(404);
  const config = settings.safeParse(env);
  if (!config.success || !db || !transport) return fail(503);
  const q = await selection(req, "openrouter");
  if (q instanceof Response) return q;
  if (
    q.paragraph !== train ||
    (q.selection && (q.selection.start !== 3 || q.selection.end !== 8))
  )
    return fail(422);
  const id = z.uuid().safeParse(req.headers.get("idempotency-key"));
  if (
    !id.success ||
    q.paragraph.length > 600 ||
    /[\r\n\u2028\u2029]/.test(q.paragraph)
  )
    return fail(400);
  const bearer = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "");
  if (!bearer) return fail(401);
  const configData = config.data;
  try {
    const auth = new AuthClient({
      url: configData.SUPABASE_URL + "/auth/v1",
      headers: { apikey: configData.SUPABASE_PUBLISHABLE_KEY },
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
    const { data, error } = await auth.getUser(bearer[1]);
    if (
      error ||
      !data.user ||
      data.user.is_anonymous ||
      data.user.id !== configData.LESY_PILOT_USER_ID
    )
      return fail(403);
    const account = data.user.id;
    if (!inWindow(env, req)) return fail(404);
    const ledger = reservations(db);
    if (!(await ledger.reserve(account, id.data))) return fail(429);
    if (!inWindow(env, req)) {
      await ledger.finish(account, id.data);
      return fail(404);
    }
    // An ambiguous timeout or invalid response leaves the slot locked for
    // operator review. No automatic retry or timeout-based budget reset.
    const answer = await openRouter(
      q,
      configData.OPENROUTER_API_KEY,
      transport,
    );
    await ledger.finish(account, id.data);
    return Response.json(answer, { headers });
  } catch {
    return fail(503);
  }
}
