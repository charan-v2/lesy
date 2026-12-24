import { poolerCA } from "./supabase-ca.ts";
import { Client } from "pg";
import { fail } from "./http.ts";
export type Database = {
  query: (
    sql: string,
    values: (string | null)[],
  ) => Promise<{ rows: Record<string, unknown>[] }>;
};
const pendingStreams = new WeakMap<Response, Promise<unknown>>();
export function trackStreamResponse(
  response: Response,
  finished: Promise<unknown>,
): Response {
  pendingStreams.set(response, finished);
  return response;
}
export async function withDatabase(
  connection: string | undefined,
  project: string,
  run: (db: Database) => Promise<Response>,
  diagnose?: (kind: string) => void,
  role: "lesy_meter" | "lesy_meter_prod" = "lesy_meter",
) {
  let client: Client | undefined;
  try {
    const url = new URL(connection ?? "");
    if (
      url.protocol !== "postgresql:" ||
      !url.hostname.endsWith(".pooler.supabase.com") ||
      url.port !== "6543" ||
      (url.search &&
        !["?sslmode=require", "?sslmode=verify-full"].includes(url.search)) ||
      url.hash ||
      url.pathname !== "/postgres" ||
      url.username !== role + "." + project ||
      !/^[a-z_]+\.[a-z0-9]+$/.test(url.username) ||
      !url.password
    ) {
      diagnose?.(
        url.username !== role + "." + project
          ? "role-or-project"
          : "connection-format",
      );
      return fail(503);
    }
    const db = {
      async query(sql: string, values: (string | null)[]) {
        if (!client) {
          client = new Client({
            host: url.hostname,
            port: 6543,
            database: "postgres",
            user: url.username,
            password: decodeURIComponent(url.password),
            ssl: { ca: poolerCA, rejectUnauthorized: true },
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
    const response = await run(db);
    const finished = pendingStreams.get(response);
    if (finished && client) {
      const activeClient = client;
      client = undefined;
      void finished.finally(() => {
        void activeClient.end().catch(() => {});
      });
    }
    return response;
  } catch (error) {
    const code =
      error instanceof Error && "code" in error ? String(error.code) : "";
    const safe = [
      "28P01",
      "28000",
      "42501",
      "42883",
      "3F000",
      "XX000",
      "ENOTFOUND",
      "ETIMEDOUT",
      "ECONNREFUSED",
      "SELF_SIGNED_CERT_IN_CHAIN",
      "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
      "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
      "ERR_TLS_CERT_ALTNAME_INVALID",
    ];
    diagnose?.(
      safe.includes(code) ? code : client ? "database-request" : "invalid-url",
    );
    return fail(503);
  } finally {
    await client?.end().catch(() => {});
  }
}
