import "server-only";
import type { Tx } from "@/server/db/client";
import { auditEvents } from "@/server/db/schema";

export type AuditMetadata = Record<string, string | number | boolean | null>;

/**
 * Append an audit event inside the caller's transaction, so the audit record
 * commits or rolls back with the change it describes. Metadata must be
 * identifiers and enumerations only, never confidential free text.
 */
export async function audit(
  tx: Tx,
  e: {
    orgId: string | null;
    actorUserId: string | null;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    result?: "SUCCESS" | "DENIED" | "FAILURE";
    metadata?: AuditMetadata;
  },
) {
  await tx.insert(auditEvents).values({
    orgId: e.orgId,
    actorUserId: e.actorUserId,
    action: e.action,
    resourceType: e.resourceType,
    resourceId: e.resourceId ?? null,
    result: e.result ?? "SUCCESS",
    metadata: e.metadata ?? null,
  });
}
