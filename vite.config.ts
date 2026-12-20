import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

// Foliate 1.0.1 grants scripts to work around a WebKit event bug. Remove
// that permission before any frame is created. Fail closed on source drift.
export default defineConfig({
  plugins: [
    {
      name: "lesy-isolated-paginator",
      resolveId(id) {
        if (id === "lesy:paginator") return "\0lesy:paginator";
      },
      load(id) {
        if (id !== "\0lesy:paginator") return;
        const source = readFileSync(
          new URL(import.meta.resolve("foliate-js/paginator.js")),
          "utf8",
        );
        const grant = "'allow-same-origin allow-scripts'";
        if (source.split(grant).length !== 2)
          throw new Error("Review Foliate frame sandbox before building");
        return source.replace(grant, "'allow-same-origin'");
      },
    },
  ],
  define: {
    "import.meta.env.LESY_PREVIEW": JSON.stringify(
      process.env.VERCEL_ENV === "preview",
    ),
  },
});
