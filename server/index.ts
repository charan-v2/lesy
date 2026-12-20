import { createServer } from "node:http";
import { Readable } from "node:stream";
import sirv from "sirv";
import preview from "../api/help.ts";
import { mode } from "./mode.ts";
import { respond } from "./endpoint.ts";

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
    "default-src 'self'; frame-ancestors 'none'; object-src 'none'; style-src 'self' 'unsafe-inline'",
  );
  if (req.url !== "/api/help") {
    if (req.method !== "GET" && req.method !== "HEAD") return fail(405);
    return assets(req, res);
  }
  res.setHeader("Cache-Control", "no-store");
  if (provider !== "preview" && req.method === "GET") {
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify(provider));
  }
  const now = Date.now();
  starts = starts.filter((t) => now - t < 60000);
  if (active >= 2 || (provider === "demo" && starts.length >= 12))
    return fail(429);
  if (provider === "demo") starts.push(now);
  active++;
  try {
    const init: RequestInit & { duplex: "half" } = {
      method: req.method,
      headers: new Headers(req.headers as Record<string, string>),
      body:
        req.method === "POST"
          ? (Readable.toWeb(req) as ReadableStream<Uint8Array>)
          : undefined,
      duplex: "half",
    };
    const input = new Request("http://" + host + req.url, init);
    const response =
      provider === "preview"
        ? await preview.fetch(input)
        : await respond(input, provider);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(new Uint8Array(await response.arrayBuffer()));
  } catch {
    fail(400);
  } finally {
    active--;
  }
}).listen(5173, "127.0.0.1");
