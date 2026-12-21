import { Client } from "pg";
import { fail } from "./http.ts";
export type Database = {
  query: (
    sql: string,
    values: (string | null)[],
  ) => Promise<{ rows: Record<string, unknown>[] }>;
};
export async function withDatabase(
  connection: string | undefined,
  project: string,
  run: (db: Database) => Promise<Response>,
) {
  let client: Client | undefined;
  try {
    const url = new URL(connection ?? "");
    if (
      url.protocol !== "postgresql:" ||
      !url.hostname.endsWith(".pooler.supabase.com") ||
      url.port !== "6543" ||
      url.search ||
      url.hash ||
      url.pathname !== "/postgres" ||
      url.username !== "lesy_meter." + project ||
      !/^[a-z_]+\.[a-z0-9]+$/.test(url.username) ||
      !url.password
    )
      return fail(503);
    const db = {
      async query(sql: string, values: (string | null)[]) {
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
    return await run(db);
  } catch {
    return fail(503);
  } finally {
    await client?.end().catch(() => {});
  }
}
