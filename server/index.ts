import { createServer } from "node:http";
import sirv from "sirv";
const host = "127.0.0.1:5173";
const assets = sirv("dist");
createServer((req, res) => {
  const fail = (status: number) => res.writeHead(status).end();
  if (req.headers.host !== host || req.socket.remoteAddress !== "127.0.0.1")
    return fail(403);
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; connect-src 'self' https://*.supabase.co; frame-ancestors 'none'; object-src 'none'; style-src 'self' 'unsafe-inline'",
  );
  if (req.url?.startsWith("/api/")) return fail(404);
  if (req.method !== "GET" && req.method !== "HEAD") return fail(405);
  return assets(req, res);
}).listen(5173, "127.0.0.1");
