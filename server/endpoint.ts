import { request, target, validate } from "../src/help.ts";
import { demo } from "./demo.ts";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
const fail = (status: number) => new Response(null, { status, headers });

// No provider selection from request data. Both transports use only
// the finite demo set. The consent header is a protocol check, not auth.
export async function respond(req: Request, mode: "demo" | "preview" | "off") {
  if (mode === "off") return fail(404);
  if (req.method !== "POST") return fail(405);
  const url = new URL(req.url);
  if (
    url.search ||
    req.headers.get("origin") !== url.origin ||
    req.headers.get("x-lesy-mode") !== mode ||
    req.headers.get("x-lesy-consent") !== "send-selection"
  )
    return fail(403);
  if (
    req.headers.get("content-type") !== "application/json" ||
    req.headers.has("content-encoding")
  )
    return fail(415);
  // The largest practice request is under 150 bytes. Bound streamed
  // bodies too, including requests without a Content-Length.
  if (Number(req.headers.get("content-length")) > 1024) return fail(413);
  if (!req.body) return fail(400);
  let q;
  try {
    const bytes = new Uint8Array(1024);
    let size = 0;
    for await (const chunk of req.body) {
      if (size + chunk.length > bytes.length) return fail(413);
      bytes.set(chunk, size);
      size += chunk.length;
    }
    q = request.parse(
      JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(
          bytes.subarray(0, size),
        ),
      ),
    );
    target(q);
  } catch {
    return fail(400);
  }
  try {
    const answer = demo(q);
    return answer ? Response.json(validate(q, answer), { headers }) : fail(422);
  } catch {
    return fail(502);
  }
}
