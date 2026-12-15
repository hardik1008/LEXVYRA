import "server-only";
import { sql } from "drizzle-orm";
import { db, type Tx } from "./client";

/**
 * Run `fn` inside a transaction whose PostgreSQL session variables identify the
 * acting user and (optionally) organisation. Row-level security policies read
 * these variables, so a query that forgets an org filter still cannot read or
 * write another tenant's rows. `set_config(..., true)` is transaction-local and
 * therefore safe with pooled connections.
 */
export async function withScope<T>(
  scope: { userId: string; orgId?: string | null },
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.user_id', ${scope.userId}, true), set_config('app.org_id', ${scope.orgId ?? ""}, true)`,
    );
    return fn(tx);
  });
}

/** Re-point the org scope inside an existing transaction (org creation / invitation acceptance). */
export async function setOrgScope(tx: Tx, orgId: string) {
  await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
}
