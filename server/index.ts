import { createServer } from "node:http";
import sirv from "sirv";
import { serveDictionary } from "./dictionary.ts";
const host = "127.0.0.1:5173";
const assets = sirv("dist");
createServer(async (req, res) => {
  const fail = (status: number) => res.writeHead(status).end();
  if (req.headers.host !== host || req.socket.remoteAddress !== "127.0.0.1")
    return fail(403);
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; connect-src 'self' https://*.supabase.co; frame-ancestors 'none'; object-src 'none'; style-src 'self' 'unsafe-inline'",
  );
  if (req.url && new URL(req.url, "http://" + host).pathname === "/api/dictionary") {
    let body: Buffer | undefined;
    if (req.method === "POST") {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += part.length;
        if (size > 1024) return fail(400);
        chunks.push(part);
      }
      body = Buffer.concat(chunks);
    }
    const requestHeaders = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (typeof value === "string") requestHeaders.set(name, value);
      else if (value) requestHeaders.set(name, value.join(", "));
    }
    const response = await serveDictionary(
      new Request("http://" + host + req.url, {
        method: req.method,
        headers: requestHeaders,
        ...(body ? { body: body.toString("utf8") } : {}),
      }),
    );
    res.writeHead(
      response.status,
      Object.fromEntries(response.headers.entries()),
    );
    return res.end(Buffer.from(await response.arrayBuffer()));
  }
  if (req.url?.startsWith("/api/")) return fail(404);
  if (req.method !== "GET" && req.method !== "HEAD") return fail(405);
  return assets(req, res);
}).listen(5173, "127.0.0.1");
