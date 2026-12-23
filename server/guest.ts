import { createHash, createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import type { Database } from "./database.ts";
import { z } from "zod";
import { fail, headers } from "./http.ts";
const cookie = "__Host-lesy";
export function guestMode(env: NodeJS.ProcessEnv) {
  return (
    env.LESY_GUEST_BETA === "parasail-zdr-v1" &&
    (env.VERCEL_ENV === "production"
      ? !env.LESY_SMOKE_OPERATOR
      : env.LESY_SMOKE_OPERATOR === "enroll") &&
    !env.LESY_QA_OPERATOR_UUID &&
    !env.LESY_MODEL_OPERATOR_UUID &&
    !env.LESY_FINAL_OPERATOR_UUID &&
    !env.LESY_EMAIL_OTP &&
    !env.LESY_ROUTE_APPROVAL
  );
}
export async function guestSession(req: Request, db: Database) {
  const ip = req.headers.get("x-vercel-forwarded-for") ?? "";
  if (!isIP(ip)) return fail(403);
  const key = z
    .string()
    .min(64)
    .parse(
      (await db.query("select lesy_meter.network_key() as secret", [])).rows[0]
        ?.secret,
    );
  const network = createHmac("sha256", key)
    .update(Math.floor(Date.now() / 3600000) + ":" + ip)
    .digest("hex");
  const matches = (req.headers.get("cookie") ?? "")
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.startsWith(cookie + "="));
  if (matches.length > 1) return fail(401);
  let token = matches[0]?.slice(cookie.length + 1);
  const call = async (action: string, id: string | null = null) =>
    (
      await db.query("select lesy_meter.guest($1,$2,$3,$4) as result", [
        createHash("sha256").update(token!).digest("hex"),
        network,
        action,
        id,
      ])
    ).rows[0]?.result;
  let actor =
    token && /^[\w-]{43}$/.test(token)
      ? z.object({ actor: z.uuid().nullable() }).parse(await call("check"))
          .actor
      : null;
  if (req.method === "GET") {
    const h = new Headers(headers);
    if (!actor) {
      token = randomBytes(32).toString("base64url");
      const issued = z
        .object({ actor: z.uuid().optional(), limited: z.boolean().optional() })
        .parse(await call("issue"));
      if (issued.limited) return fail(429);
      actor = z.uuid().parse(issued.actor);
      h.set(
        "Set-Cookie",
        cookie +
          "=" +
          token +
          "; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000",
      );
    }
    return Response.json({ guest: actor }, { headers: h });
  }
  if (!actor || req.headers.get("x-lesy-browser") !== actor) return fail(401);
  return { actor, reserve: (id: string) => call("reserve", id) };
}
