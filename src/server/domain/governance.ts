import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/server/db/client";
import { sequential } from "@/server/db/sequential";
import { corporateEntities, documents, entityOfficers, governanceRecords, user } from "@/server/db/schema";
import { audit } from "@/server/audit/audit";
import { UserError } from "@/server/actions";
import { AuthorizationError, hasPermission } from "@/server/permissions/policy";
import { documentReadable } from "@/server/permissions/access-sql";
import { loadDoc } from "./documents";
import { NotFoundError, type OrgActor } from "./matters";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.");
const optionalDate = z.union([z.literal(""), isoDate]).optional().transform((v) => v || null);

export const OFFICER_ROLES = ["DIRECTOR", "SECRETARY", "OFFICER", "AUTHORISED_SIGNATORY"] as const;
export const GOVERNANCE_KINDS = ["BOARD_MEETING", "SHAREHOLDER_MEETING", "WRITTEN_RESOLUTION", "STATUTORY_FILING", "OTHER"] as const;

async function entityOf(tx: Tx, a: OrgActor, entityId: string) {
  if (!z.string().uuid().safeParse(entityId).success) throw new NotFoundError();
  const [e] = await tx.select({ id: corporateEntities.id }).from(corporateEntities).where(and(eq(corporateEntities.id, entityId), eq(corporateEntities.orgId, a.orgId)));
  if (!e) throw new NotFoundError();
  return e;
}
const requireManage = (a: OrgActor) => { if (!hasPermission(a.role, "entities.manage")) throw new AuthorizationError(); };

export const officerSchema = z.object({
  entityId: z.string().uuid(),
  personName: z.string().trim().min(2).max(200),
  role: z.enum(OFFICER_ROLES),
  appointedOn: optionalDate,
});

export async function addOfficer(tx: Tx, a: OrgActor, input: z.infer<typeof officerSchema>) {
  requireManage(a);
  await entityOf(tx, a, input.entityId);
  const [o] = await tx.insert(entityOfficers).values({ orgId: a.orgId, createdBy: a.userId, ...input }).returning({ id: entityOfficers.id });
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "entity.officer_add", resourceType: "corporate_entity", resourceId: input.entityId, metadata: { officerId: o.id, role: input.role } });
}

export const ceaseSchema = z.object({ entityId: z.string().uuid(), officerId: z.string().uuid(), ceasedOn: isoDate });

export async function ceaseOfficer(tx: Tx, a: OrgActor, input: z.infer<typeof ceaseSchema>) {
  requireManage(a);
  const [o] = await tx.select().from(entityOfficers).where(and(eq(entityOfficers.id, input.officerId), eq(entityOfficers.entityId, input.entityId), eq(entityOfficers.orgId, a.orgId), isNull(entityOfficers.ceasedOn)));
  if (!o) throw new NotFoundError();
  if (o.appointedOn && input.ceasedOn < o.appointedOn) throw new UserError("The end date cannot be before the appointment date.");
  await tx.update(entityOfficers).set({ ceasedOn: input.ceasedOn }).where(eq(entityOfficers.id, o.id));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "entity.officer_cease", resourceType: "corporate_entity", resourceId: input.entityId, metadata: { officerId: o.id } });
}

export const governanceSchema = z.object({
  entityId: z.string().uuid(),
  kind: z.enum(GOVERNANCE_KINDS),
  title: z.string().trim().min(3).max(200),
  heldOn: isoDate,
  summary: z.string().trim().max(4000).optional().transform((v) => v || null),
  documentId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
});

export async function addGovernanceRecord(tx: Tx, a: OrgActor, input: z.infer<typeof governanceSchema>) {
  requireManage(a);
  await entityOf(tx, a, input.entityId);
  if (input.documentId) await loadDoc(tx, a, input.documentId); // can only link documents you can read
  const [r] = await tx.insert(governanceRecords).values({ orgId: a.orgId, createdBy: a.userId, ...input }).returning({ id: governanceRecords.id });
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "entity.governance_add", resourceType: "corporate_entity", resourceId: input.entityId, metadata: { recordId: r.id, kind: input.kind } });
}

export async function getGovernance(tx: Tx, a: OrgActor, entityId: string) {
  await entityOf(tx, a, entityId);
  const [officers, records] = await sequential([
    () => tx.select().from(entityOfficers).where(eq(entityOfficers.entityId, entityId))
      .orderBy(sql`${entityOfficers.ceasedOn} is not null`, asc(entityOfficers.role), asc(entityOfficers.personName)),
    () => tx.select({ r: governanceRecords, createdByName: user.name }).from(governanceRecords).innerJoin(user, eq(user.id, governanceRecords.createdBy))
      .where(eq(governanceRecords.entityId, entityId)).orderBy(desc(governanceRecords.heldOn)).limit(200),]);
  const docIds = records.flatMap((x) => (x.r.documentId ? [x.r.documentId] : []));
  const readable = docIds.length && hasPermission(a.role, "documents.read")
    ? await tx.select({ id: documents.id, title: documents.title }).from(documents).where(and(eq(documents.orgId, a.orgId), inArray(documents.id, docIds), documentReadable(a)))
    : [];
  const titles = new Map(readable.map((d) => [d.id, d.title]));
  return {
    officers,
    records: records.map(({ r, createdByName }) => ({
      ...r, createdByName,
      // A linked document the viewer cannot read is reported as restricted, never named.
      document: r.documentId ? (titles.has(r.documentId) ? { id: r.documentId, title: titles.get(r.documentId)! } : { id: null, title: null }) : null,
    })),
  };
}
