import "server-only";
import { and, asc, desc, eq, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/server/db/client";
import { corporateEntities, matters, memberships, obligations, user } from "@/server/db/schema";
import { audit } from "@/server/audit/audit";
import { UserError } from "@/server/actions";
import { AuthorizationError, CLASSIFICATIONS, CONFIDENTIAL_READER_ROLES, canReadClassified, hasPermission } from "@/server/permissions/policy";
import { matterReadable } from "@/server/permissions/access-sql";
import { NotFoundError, type OrgActor } from "./matters";

export const OBLIGATION_TYPES = ["CONTRACTUAL", "RENEWAL", "REGULATORY", "CORPORATE_FILING", "INTERNAL"] as const;

export function obligationReadable(a: OrgActor) {
  if (!hasPermission(a.role, "obligations.read") || a.role === "EXTERNAL_COUNSEL") return sql`false`;
  return or(
    eq(obligations.createdBy, a.userId),
    eq(obligations.ownerUserId, a.userId),
    sql`${obligations.classification} in ('PUBLIC','INTERNAL')`,
    CONFIDENTIAL_READER_ROLES.includes(a.role) ? eq(obligations.classification, "CONFIDENTIAL") : sql`false`,
  )!;
}

export const obligationSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(3000).optional().transform((v) => v || null),
  obligationType: z.enum(OBLIGATION_TYPES),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a due date."),
  reminderDaysBefore: z.coerce.number().int().min(0).max(365).default(14),
  ownerUserId: z.string().optional().transform((v) => v || null),
  matterId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  entityId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  classification: z.enum(CLASSIFICATIONS).default("INTERNAL"),
});

export async function createObligation(tx: Tx, a: OrgActor, input: z.infer<typeof obligationSchema>) {
  if (!hasPermission(a.role, "obligations.manage")) throw new AuthorizationError();
  if (input.matterId) {
    const [m] = await tx.select({ id: matters.id }).from(matters).where(and(eq(matters.id, input.matterId), eq(matters.orgId, a.orgId), matterReadable(a)));
    if (!m) throw new UserError("Matter not found.");
  }
  if (input.ownerUserId) {
    const [m] = await tx.select({ role: memberships.role }).from(memberships)
      .where(and(eq(memberships.orgId, a.orgId), eq(memberships.userId, input.ownerUserId), eq(memberships.status, "ACTIVE")));
    if (!m || m.role === "EXTERNAL_COUNSEL" || m.role === "VIEWER") throw new UserError("The owner must be an active internal member.");
  }
  if (input.entityId) {
    const [e] = await tx.select({ id: corporateEntities.id }).from(corporateEntities).where(and(eq(corporateEntities.id, input.entityId), eq(corporateEntities.orgId, a.orgId)));
    if (!e) throw new UserError("Entity not found.");
  }
  const [o] = await tx.insert(obligations).values({ orgId: a.orgId, createdBy: a.userId, ...input }).returning({ id: obligations.id });
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "obligation.create", resourceType: "obligation", resourceId: o.id });
  return o;
}

export async function listObligations(tx: Tx, a: OrgActor, view: "open" | "completed" = "open") {
  return tx.select({
      id: obligations.id, title: obligations.title, description: obligations.description, obligationType: obligations.obligationType,
      dueDate: obligations.dueDate, reminderDaysBefore: obligations.reminderDaysBefore, status: obligations.status,
      classification: obligations.classification, ownerName: user.name, ownerUserId: obligations.ownerUserId,
      matterId: obligations.matterId, entityName: corporateEntities.legalName, completionNote: obligations.completionNote, completedAt: obligations.completedAt,
      matterRef: sql<string | null>`(select reference from matters m where m.id = obligations.matter_id)`,
    })
    .from(obligations).leftJoin(user, eq(user.id, obligations.ownerUserId)).leftJoin(corporateEntities, eq(corporateEntities.id, obligations.entityId))
    .where(and(eq(obligations.orgId, a.orgId), obligationReadable(a), view === "open" ? eq(obligations.status, "OPEN") : sql`${obligations.status} <> 'OPEN'`))
    .orderBy(view === "open" ? asc(obligations.dueDate) : desc(obligations.completedAt)).limit(500);
}

export const closeSchema = z.object({
  obligationId: z.string().uuid(),
  outcome: z.enum(["COMPLETED", "WAIVED"]),
  note: z.string().trim().min(3, "Record how this was satisfied or why it was waived.").max(2000),
});

export async function closeObligation(tx: Tx, a: OrgActor, input: z.infer<typeof closeSchema>) {
  const [o] = await tx.select().from(obligations).where(and(eq(obligations.id, input.obligationId), eq(obligations.orgId, a.orgId)));
  if (!o || !canReadClassified(a, o.classification, o.createdBy) && o.ownerUserId !== a.userId) throw new NotFoundError();
  const isOwner = o.ownerUserId === a.userId;
  if (!(isOwner || hasPermission(a.role, "obligations.manage"))) throw new AuthorizationError();
  if (input.outcome === "WAIVED" && !hasPermission(a.role, "obligations.manage")) throw new AuthorizationError("Only obligation managers can waive.");
  if (o.status !== "OPEN") throw new UserError("This obligation is already closed.");
  await tx.update(obligations).set({ status: input.outcome, completionNote: input.note, completedBy: a.userId, completedAt: new Date() }).where(eq(obligations.id, o.id));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: `obligation.${input.outcome.toLowerCase()}`, resourceType: "obligation", resourceId: o.id });
}
