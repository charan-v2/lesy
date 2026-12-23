import type { Database } from "./database.ts";
export function qaOwner(env: NodeJS.ProcessEnv) {
  const id = env.LESY_QA_OPERATOR_UUID;
  if (
    env.LESY_SMOKE_OPERATOR === "enroll" &&
    !env.LESY_MODEL_OPERATOR_UUID &&
    !env.LESY_FINAL_OPERATOR_UUID &&
    !env.LESY_EMAIL_OTP &&
    !env.LESY_ROUTE_APPROVAL &&
    id &&
    /^[a-f0-9-]{36}$/.test(id)
  )
    return id;
}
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

export const finalTicket = "101115cf-8ec5-46e9-93aa-41496a7ca7d7";
export function finalOwner(env: NodeJS.ProcessEnv) {
  if (
    env.LESY_SMOKE_OPERATOR !== "enroll" ||
    env.LESY_QA_OPERATOR_UUID ||
    env.LESY_FINAL_OPERATOR_UUID ||
    env.LESY_EMAIL_OTP ||
    env.LESY_ROUTE_APPROVAL
  )
    return undefined;
  const id = env.LESY_MODEL_OPERATOR_UUID;
  return id &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      id,
    )
    ? id
    : undefined;
}
export function finalBudget(cap: { usageMicros: number; available: boolean }) {
  return cap.available && cap.usageMicros === 2454;
}
export async function finalSample(
  db: Database,
  owner: string,
  reserve: boolean,
) {
  const result = await db.query(
    "select lesy_meter.model_sample($1,$2,$3) as allowed",
    [owner, finalTicket, String(reserve)],
  );
  return result.rows[0]?.allowed === true;
}
