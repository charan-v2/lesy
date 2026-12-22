import type { Database } from "./database.ts";
export const recoveryTicket = "c647fbec-a637-427b-9bb0-459ba4bbacea";
export async function schemaRecovery(
  db: Database,
  owner: string,
  reserve: boolean,
) {
  const result = await db.query(
    "select lesy_meter.schema_recovery($1,$2,$3) as allowed",
    [owner, recoveryTicket, String(reserve)],
  );
  return result.rows[0]?.allowed === true;
}
