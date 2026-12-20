import { createServer } from "node:http";
import sirv from "sirv";
import { request, target, validate } from "../src/help.ts";
import { mode, live, demo } from "./provider.ts";

const host = "127.0.0.1:5173";
const provider = mode(process.env);
const assets = sirv("dist");
let starts: number[] = [];
let active = 0;
createServer(async (req, res) => {
  const fail = (status: number) => res.writeHead(status).end();
  if (req.headers.host !== host || req.socket.remoteAddress !== "127.0.0.1")
    return fail(403);
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; frame-src blob:; img-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; style-src 'self' 'unsafe-inline'",
  );
  if (req.url !== "/api/help") {
    if (req.method !== "GET" && req.method !== "HEAD") return fail(405);
    return assets(req, res);
  }
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  if (req.method === "GET") return res.end(JSON.stringify(provider));
  if (provider === "off") return fail(503);
  if (
    req.method !== "POST" ||
    req.headers.origin !== "http://" + host ||
    req.headers["x-lesy-mode"] !== provider ||
    req.headers["content-type"] !== "application/json"
  )
    return fail(403);
  let q;
  try {
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 20000) return fail(413);
    }
    q = request.parse(JSON.parse(body));
    target(q);
  } catch {
    return fail(400);
  }
  const now = Date.now();
  starts = starts.filter((t) => now - t < 60000);
  if (active >= 2 || starts.length >= 12) return fail(429);
  starts.push(now);
  active++;
  try {
    const raw = provider === "demo" ? demo(q) : await live(q);
    if (provider === "demo" && !raw) return fail(422);
    res.end(JSON.stringify(validate(q, raw)));
  } catch {
    fail(502);
  } finally {
    active--;
  }
}).listen(5173, "127.0.0.1");
