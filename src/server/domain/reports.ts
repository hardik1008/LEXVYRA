import "server-only";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/server/db/client";
import { sequential } from "@/server/db/sequential";
import { aiExecutions, approvalRequests, auditEvents, documents, matters, obligations, user } from "@/server/db/schema";
import { AuthorizationError, hasPermission } from "@/server/permissions/policy";
import type { OrgActor } from "./matters";

/**
 * Operational metrics. Every figure is a direct count over the organisation's
 * own records; definitions are shown next to each number. Counts are
 * aggregate-only and contain no restricted content.
 */
export async function orgMetrics(tx: Tx, a: OrgActor) {
  if (!hasPermission(a.role, "audit.read")) throw new AuthorizationError();
  const n = (q: Promise<{ n: number }[]>) => q.then((r) => r[0]?.n ?? 0);
  const c = sql<number>`count(*)::int`;
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [openMatters, mattersOpened30, docs, pendingApprovals, approvalTurnaroundHrs, overdue, due30, vyraAsked30, vyraBlocked30, denied30] = await sequential([
    () => n(tx.select({ n: c }).from(matters).where(and(eq(matters.orgId, a.orgId), sql`${matters.status} in ('INTAKE','OPEN','ON_HOLD')`))),
    () => n(tx.select({ n: c }).from(matters).where(and(eq(matters.orgId, a.orgId), gte(matters.createdAt, since)))),
    () => n(tx.select({ n: c }).from(documents).where(and(eq(documents.orgId, a.orgId), sql`${documents.archivedAt} is null`))),
    () => n(tx.select({ n: c }).from(approvalRequests).where(and(eq(approvalRequests.orgId, a.orgId), eq(approvalRequests.status, "PENDING")))),
    () => tx.select({ h: sql<number | null>`round(extract(epoch from percentile_cont(0.5) within group (order by ${approvalRequests.resolvedAt} - ${approvalRequests.createdAt})) / 3600, 1)::float` })
      .from(approvalRequests).where(and(eq(approvalRequests.orgId, a.orgId), sql`${approvalRequests.status} in ('APPROVED','REJECTED')`, gte(approvalRequests.resolvedAt, since)))
      .then((r) => r[0]?.h ?? null),
    () => n(tx.select({ n: c }).from(obligations).where(and(eq(obligations.orgId, a.orgId), eq(obligations.status, "OPEN"), lt(obligations.dueDate, sql`current_date`)))),
    () => n(tx.select({ n: c }).from(obligations).where(and(eq(obligations.orgId, a.orgId), eq(obligations.status, "OPEN"), sql`${obligations.dueDate} between current_date and current_date + 30`))),
    () => n(tx.select({ n: c }).from(aiExecutions).where(and(eq(aiExecutions.orgId, a.orgId), gte(aiExecutions.createdAt, since)))),
    () => n(tx.select({ n: c }).from(aiExecutions).where(and(eq(aiExecutions.orgId, a.orgId), eq(aiExecutions.status, "BLOCKED"), gte(aiExecutions.createdAt, since)))),
    () => n(tx.select({ n: c }).from(auditEvents).where(and(eq(auditEvents.orgId, a.orgId), eq(auditEvents.result, "DENIED"), gte(auditEvents.createdAt, since)))),]);
  return { openMatters, mattersOpened30, docs, pendingApprovals, approvalTurnaroundHrs, overdue, due30, vyraAsked30, vyraBlocked30, denied30 };
}

export const auditFilterSchema = z.object({
  result: z.enum(["SUCCESS", "DENIED", "FAILURE"]).optional().catch(undefined),
  action: z.string().regex(/^[a-z_.]{1,60}$/).optional().catch(undefined),
  before: z.string().datetime().optional().catch(undefined),
});

/** Audit log: metadata only (actions, resource ids, results). Never document or record content. */
export async function auditLog(tx: Tx, a: OrgActor, f: z.infer<typeof auditFilterSchema>, limit = 100) {
  if (!hasPermission(a.role, "audit.read")) throw new AuthorizationError();
  const rows = await tx.select({
      id: auditEvents.id, action: auditEvents.action, resourceType: auditEvents.resourceType, resourceId: auditEvents.resourceId,
      result: auditEvents.result, createdAt: auditEvents.createdAt, actorName: user.name, actorEmail: user.email,
    })
    .from(auditEvents).leftJoin(user, eq(user.id, auditEvents.actorUserId))
    .where(and(
      eq(auditEvents.orgId, a.orgId),
      f.result ? eq(auditEvents.result, f.result) : undefined,
      f.action ? sql`${auditEvents.action} like ${f.action.replace(/[%_]/g, "\\$&") + "%"}` : undefined,
      f.before ? lt(auditEvents.createdAt, new Date(f.before)) : undefined,
    ))
    .orderBy(desc(auditEvents.createdAt)).limit(limit + 1);
  return { rows: rows.slice(0, limit), next: rows.length > limit ? rows[limit - 1].createdAt.toISOString() : null };
}
