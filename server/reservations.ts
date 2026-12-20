// Each query must be an independently committed statement on the same
// durable Postgres primary across instances. Do not wrap the call in a tx.
export interface Database {
  query(sql: string, values: string[]): Promise<{ rows: unknown[] }>;
}

// Reserve against the entire listed 400k context at $0.75/M, plus
// 1,200 output tokens at $4.50/M, rounded up. No reconciliation or refunds.
export function reservations(db: Database) {
  return {
    async reserve(account: string, id: string) {
      const result = await db.query(
        `update lesy_private.pilot
        set reserved_micros = reserved_micros + 320000,
            attempts = array_append(attempts, $2::uuid), active = $2::uuid
        where account = $1::uuid and active is null
          and cardinality(attempts) < request_limit
          and not ($2::uuid = any(attempts))
          and reserved_micros + 320000 <= ceiling_micros
        returning singleton`,
        [account, id],
      );
      return result.rows.length === 1;
    },
    async finish(account: string, id: string) {
      const result = await db.query(
        `update lesy_private.pilot set active = null
         where account = $1::uuid and active = $2::uuid returning singleton`,
        [account, id],
      );
      if (result.rows.length !== 1) throw Error();
    },
  };
}
