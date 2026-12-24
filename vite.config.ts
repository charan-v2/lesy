import { defineConfig, type Plugin } from "vite";
import { serveDictionary } from "./server/dictionary.ts";

const dictionaryApi: Plugin = {
  name: "lesy-local-dictionary",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (
        !req.url ||
        new URL(req.url, "http://localhost").pathname !== "/api/dictionary"
      )
        return next();

      void (async () => {
        let body: Buffer | undefined;
        if (req.method === "POST") {
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req) {
            const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            size += part.length;
            if (size > 1024) {
              res.writeHead(400, {
                "Cache-Control": "private, no-store",
                "X-Content-Type-Options": "nosniff",
              });
              res.end();
              return;
            }
            chunks.push(part);
          }
          body = Buffer.concat(chunks);
        }

        const headers = new Headers();
        for (const [name, value] of Object.entries(req.headers)) {
          if (typeof value === "string") headers.set(name, value);
          else if (value) headers.set(name, value.join(", "));
        }
        const response = await serveDictionary(
          new Request(new URL(req.url!, "http://localhost:5173"), {
            method: req.method,
            headers,
            ...(body ? { body: body.toString("utf8") } : {}),
          }),
        );
        res.writeHead(
          response.status,
          Object.fromEntries(response.headers.entries()),
        );
        res.end(Buffer.from(await response.arrayBuffer()));
      })().catch(next);
    });
  },
};

export default defineConfig({ plugins: [dictionaryApi] });
