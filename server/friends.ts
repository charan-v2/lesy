import { z } from "zod";
import { inFriendsWindow } from "./mode.ts";
import { authenticatedUser } from "./access.ts";
import { boundedJson, fail, headers } from "./selection.ts";
import { openRouter } from "./provider.ts";
import type { Database } from "./reservations.ts";
import { exampleQuery } from "../src/practice.ts";

const choice = z.strictObject({
  example: z.enum(["train", "price", "banks"]),
  word: z.int().nonnegative().nullable(),
});

export async function friends(
  req: Request,
  env: NodeJS.ProcessEnv,
  db: Database,
  transport: typeof fetch,
) {
  if (!inFriendsWindow(env, req)) return fail(404);
  if (req.method !== "POST") return fail(405);
  const url = new URL(req.url);
  if (
    url.search ||
    req.headers.get("origin") !== url.origin ||
    req.headers.get("x-lesy-consent") !== "send-example-to-openrouter"
  )
    return fail(403);
  if (
    req.headers.get("content-type") !== "application/json" ||
    req.headers.has("content-encoding")
  )
    return fail(415);
  const id = z.uuid().safeParse(req.headers.get("idempotency-key"));
  if (!id.success) return fail(400);
  const bearer = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "");
  if (!bearer) return fail(401);
  let q;
  try {
    const input = choice.parse(await boundedJson(req, 128));
    q = exampleQuery(input);
    if (!q) return fail(422);
  } catch {
    return fail(400);
  }
  if (!env.OPENROUTER_API_KEY?.trim() || !db || !transport) return fail(503);
  try {
    const user = await authenticatedUser(
      env.SUPABASE_URL!,
      env.SUPABASE_PUBLISHABLE_KEY!,
      bearer[1],
      transport,
    );
    if (
      !user ||
      !user.email_confirmed_at ||
      user.is_anonymous ||
      !z.uuid().safeParse(user.id).success
    )
      return fail(403);
    if (!inFriendsWindow(env, req)) return fail(404);
    const params = [user.id, id.data];
    const reservation = await db.query(
      "select lesy_beta.reserve($1,$2) as result",
      params,
    );
    const state = (reservation.rows[0] as { result?: unknown } | undefined)
      ?.result;
    if (state !== "ok")
      return fail(
        state === "denied"
          ? 403
          : state === "limit"
            ? 429
            : state === "busy"
              ? 409
              : 503,
      );
    const finish = async () => {
      const result = await db.query(
        "select lesy_beta.finish($1,$2) as allowed",
        params,
      );
      return (
        (result.rows[0] as { allowed?: unknown } | undefined)?.allowed === true
      );
    };
    if (!inFriendsWindow(env, req)) {
      await finish();
      return fail(404);
    }
    const answer = await openRouter(q, env.OPENROUTER_API_KEY, transport);
    if (!(await finish()) || !inFriendsWindow(env, req)) return fail(403);
    return Response.json(answer, { headers });
  } catch {
    return fail(503);
  }
}
