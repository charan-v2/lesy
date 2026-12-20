import { Client } from "pg";
import { inWindow } from "../server/mode.ts";
import { pilot } from "../server/pilot.ts";
import { fail } from "../server/selection.ts";

// A dedicated non-owner role via the Supabase transaction pooler. Each
// statement autocommits. Connect lazily, only after remote identity checks.
export default {
  async fetch(req: Request) {
    if (!inWindow(process.env, req)) return fail(404);
    if (req.method !== "POST") return fail(405);
    let client: Client | undefined;
    try {
      const url = new URL(process.env.LESY_PILOT_DATABASE_URL ?? "");
      if (
        url.protocol !== "postgresql:" ||
        !url.hostname.endsWith(".pooler.supabase.com") ||
        url.port !== "6543" ||
        url.search ||
        url.hash ||
        url.pathname !== "/postgres" ||
        !/^lesy_pilot\.[a-z0-9]+$/.test(url.username) ||
        !url.password
      )
        return fail(503);
      const db = {
        async query(sql: string, values: string[]) {
          if (!client) {
            client = new Client({
              host: url.hostname,
              port: 6543,
              database: "postgres",
              user: url.username,
              password: decodeURIComponent(url.password),
              ssl: { rejectUnauthorized: true },
              connectionTimeoutMillis: 5000,
              query_timeout: 5000,
            });
            client.on("error", () => {
              /* No sensitive connection details in logs. */
            });
            await client.connect();
          }
          return client.query(sql, values);
        },
      };
      return await pilot(req, process.env, db, fetch);
    } catch {
      return fail(503);
    } finally {
      await client?.end().catch(() => {});
    }
  },
};
