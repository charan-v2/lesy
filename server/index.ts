import { createServer } from "node:http";
import sirv from "sirv";
import { authenticatedUser } from "./access.ts";
import { withDatabase } from "./database.ts";
import { serveDictionary } from "./dictionary.ts";
import { serve } from "./service.ts";

const defaultHost = "127.0.0.1:5173";

export type LocalServerDeps = {
  host?: string;
  origin?: string;
  env?: NodeJS.ProcessEnv;
  transport?: typeof fetch;
  run?: typeof withDatabase;
  identify?: typeof authenticatedUser;
};

export function createLocalServer(deps: LocalServerDeps = {}) {
  const host = deps.host ?? defaultHost;
  const origin = deps.origin ?? "http://" + host;
  const env = deps.env ?? process.env;
  const transport = deps.transport ?? fetch;
  const run = deps.run ?? withDatabase;
  const identify = deps.identify ?? authenticatedUser;
  let assets: ReturnType<typeof sirv> | undefined;

  return createServer(async (req, res) => {
    const fail = (status: number) => res.writeHead(status).end();
    if (req.headers.host !== host || req.socket.remoteAddress !== "127.0.0.1")
      return fail(403);
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; connect-src 'self' https://*.supabase.co; frame-ancestors 'none'; object-src 'none'; style-src 'self' 'unsafe-inline'",
    );
    const pathname = req.url ? new URL(req.url, origin).pathname : "";
    if (pathname === "/api/dictionary") {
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
        new Request(origin + req.url, {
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
    if (pathname === "/api/help") {
      let body: Buffer | undefined;
      if (req.method === "POST") {
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of req) {
          const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          size += part.length;
          if (size > 16384) return fail(400);
          chunks.push(part);
        }
        body = Buffer.concat(chunks);
      }
      const requestHeaders = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (typeof value === "string") requestHeaders.set(name, value);
        else if (value) requestHeaders.set(name, value.join(", "));
      }
      const abort = new AbortController();
      const onClose = () => {
        if (!res.writableEnded) abort.abort();
      };
      res.once("close", onClose);
      try {
        const response = await serve(
          new Request(origin + req.url, {
            method: req.method,
            headers: requestHeaders,
            signal: abort.signal,
            ...(body ? { body: body.toString("utf8") } : {}),
          }),
          env,
          transport,
          run,
          identify,
        );
        res.writeHead(
          response.status,
          Object.fromEntries(response.headers.entries()),
        );
        if (!response.body) {
          return res.end();
        }
        res.flushHeaders();
        const reader = response.body.getReader();
        const cancelReader = () => {
          void reader.cancel().catch(() => {});
        };
        res.once("close", cancelReader);
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (res.writableEnded || res.destroyed) {
              cancelReader();
              break;
            }
            res.write(value);
          }
          if (!res.writableEnded && !res.destroyed) res.end();
        } finally {
          res.off("close", cancelReader);
          reader.releaseLock();
        }
        return;
      } finally {
        res.off("close", onClose);
      }
    }
    if (req.url?.startsWith("/api/")) return fail(404);
    if (req.method !== "GET" && req.method !== "HEAD") return fail(405);
    assets ??= sirv("dist");
    return assets(req, res);
  });
}

if (import.meta.main) {
  createLocalServer().listen(5173, "127.0.0.1");
}
