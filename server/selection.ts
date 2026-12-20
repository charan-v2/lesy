import { request, target } from "../src/help.ts";

export const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
export const fail = (status: number) => new Response(null, { status, headers });

export async function boundedJson(message: Request | Response, limit: number) {
  if (!message.body) throw Error();
  const bytes = new Uint8Array(limit);
  let size = 0;
  for await (const chunk of message.body) {
    if (size + chunk.length > limit) throw RangeError();
    bytes.set(chunk, size);
    size += chunk.length;
  }
  return JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)),
  ) as unknown;
}

// A disclosure and deliberate action are required in the client.
// The header distinguishes the action, but provides no authentication.
export async function selection(
  req: Request,
  mode: "demo" | "preview" | "openrouter",
) {
  if (req.method !== "POST") return fail(405);
  const url = new URL(req.url);
  const consent =
    mode === "openrouter" ? "send-to-openrouter" : "send-selection";
  if (
    url.search ||
    req.headers.get("origin") !== url.origin ||
    req.headers.get("x-lesy-mode") !== mode ||
    req.headers.get("x-lesy-consent") !== consent
  )
    return fail(403);
  if (
    req.headers.get("content-type") !== "application/json" ||
    req.headers.has("content-encoding")
  )
    return fail(415);
  if (Number(req.headers.get("content-length")) > 1024) return fail(413);
  try {
    const q = request.parse(await boundedJson(req, 1024));
    target(q);
    return q;
  } catch (e) {
    return fail(e instanceof RangeError ? 413 : 400);
  }
}
