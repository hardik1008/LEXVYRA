import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { Tx } from "@/server/db/client";
import { memoryConflicts, memoryRecords, user } from "@/server/db/schema";
import { audit } from "@/server/audit/audit";
import { UserError } from "@/server/actions";
import { AuthorizationError, CLASSIFICATIONS, canReadClassified, hasPermission } from "@/server/permissions/policy";
import { memoryReadable } from "@/server/permissions/access-sql";
import { NotFoundError, type OrgActor } from "./matters";

/**
 * Structured company memory with provenance. Rules:
 *  - Every record keeps its origin (provenance) and source.
 *  - Contradicting records on the same subject are both marked DISPUTED and a
 *    conflict is opened; only a human with memory.verify can resolve it.
 *  - Superseded records are never deleted.
 *  - AI_INFERRED records can only become VERIFIED by an explicit human action.
 */
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export const memorySchema = z.object({
  kind: z.enum(["FACT", "PREFERENCE"]),
  subject: z.string().trim().min(2, "Name the subject, e.g. “Fiscal year end”.").max(120),
  statement: z.string().trim().min(2).max(2000),
  classification: z.enum(CLASSIFICATIONS).default("INTERNAL"),
  sourceReference: z.string().trim().max(300).optional().transform((v) => v || null),
  sourcePassage: z.string().trim().max(2000).optional().transform((v) => v || null),
  effectiveDate: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).optional().transform((v) => v || null),
});

export async function createMemory(tx: Tx, a: OrgActor, input: z.infer<typeof memorySchema>, provenance: "USER_PROVIDED" | "AI_INFERRED" = "USER_PROVIDED") {
  if (!hasPermission(a.role, "memory.write")) throw new AuthorizationError();
  const subjectKey = input.subject.trim();
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"memory:" + a.orgId + ":" + norm(subjectKey)}))`);
  // Conflict detection only against records the author can read (prevents existence leaks of restricted records).
  const current = await tx.select().from(memoryRecords).where(and(
    eq(memoryRecords.orgId, a.orgId), sql`lower(${memoryRecords.subjectKey}) = ${norm(subjectKey)}`,
    inArray(memoryRecords.status, ["UNVERIFIED", "VERIFIED", "DISPUTED"]), eq(memoryRecords.kind, input.kind), memoryReadable(a),
  ));
  if (current.some((c) => norm(c.statement) === norm(input.statement))) throw new UserError("This exact statement is already recorded for this subject.");
  const conflicting = current.length > 0;
  const [rec] = await tx.insert(memoryRecords).values({
    orgId: a.orgId, kind: input.kind, subjectKey, statement: input.statement, provenance,
    status: conflicting ? "DISPUTED" : "UNVERIFIED", classification: input.classification,
    sourceReference: input.sourceReference, sourcePassage: input.sourcePassage, effectiveDate: input.effectiveDate, createdBy: a.userId,
  }).returning({ id: memoryRecords.id });
  for (const c of current) {
    await tx.update(memoryRecords).set({ status: "DISPUTED" }).where(eq(memoryRecords.id, c.id));
    await tx.insert(memoryConflicts).values({ orgId: a.orgId, subjectKey, existingRecordId: c.id, incomingRecordId: rec.id });
  }
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "memory.create", resourceType: "memory_record", resourceId: rec.id, metadata: { conflict: conflicting, provenance } });
  return { id: rec.id, conflict: conflicting };
}

async function loadReadable(tx: Tx, a: OrgActor, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw new NotFoundError();
  const [r] = await tx.select().from(memoryRecords).where(and(eq(memoryRecords.id, id), eq(memoryRecords.orgId, a.orgId)));
  if (!r || !canReadClassified(a, r.classification, r.createdBy)) throw new NotFoundError();
  return r;
}

export async function verifyMemory(tx: Tx, a: OrgActor, id: string) {
  if (!hasPermission(a.role, "memory.verify")) throw new AuthorizationError("Only lawyers and legal administrators can verify knowledge.");
  const r = await loadReadable(tx, a, id);
  if (r.status === "DISPUTED") throw new UserError("Resolve the open conflict before verifying.");
  if (r.status !== "UNVERIFIED") throw new UserError("Only unverified records can be verified.");
  if (r.createdBy === a.userId) throw new UserError("A different person must verify a record you created.");
  await tx.update(memoryRecords).set({ status: "VERIFIED", verifiedBy: a.userId, verifiedAt: new Date() }).where(eq(memoryRecords.id, r.id));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "memory.verify", resourceType: "memory_record", resourceId: r.id, metadata: { provenance: r.provenance } });
}

export const resolveSchema = z.object({
  conflictId: z.string().uuid(),
  keepRecordId: z.string().uuid(),
  note: z.string().trim().min(3, "Explain the resolution.").max(1000),
});

export async function resolveConflict(tx: Tx, a: OrgActor, input: z.infer<typeof resolveSchema>) {
  if (!hasPermission(a.role, "memory.verify")) throw new AuthorizationError("Only lawyers and legal administrators can resolve conflicts.");
  const [c] = await tx.select().from(memoryConflicts).where(and(eq(memoryConflicts.id, input.conflictId), eq(memoryConflicts.orgId, a.orgId)));
  if (!c || c.status !== "OPEN") throw new UserError("This conflict is no longer open.");
  if (![c.existingRecordId, c.incomingRecordId].includes(input.keepRecordId)) throw new UserError("Choose one of the conflicting records.");
  const keep = await loadReadable(tx, a, input.keepRecordId);
  const dropId = keep.id === c.existingRecordId ? c.incomingRecordId : c.existingRecordId;
  await loadReadable(tx, a, dropId);
  const now = new Date();
  await tx.update(memoryRecords).set({ status: "SUPERSEDED", supersededById: keep.id, supersededAt: now }).where(eq(memoryRecords.id, dropId));
  await tx.update(memoryConflicts).set({ status: "RESOLVED", keptRecordId: keep.id, resolutionNote: input.note, resolvedBy: a.userId, resolvedAt: now }).where(eq(memoryConflicts.id, c.id));
  // The kept record becomes VERIFIED only if no other open conflicts involve it.
  const [{ open }] = await tx.select({ open: sql<number>`count(*)::int` }).from(memoryConflicts)
    .where(and(eq(memoryConflicts.status, "OPEN"), sql`(${memoryConflicts.existingRecordId} = ${keep.id} or ${memoryConflicts.incomingRecordId} = ${keep.id})`));
  if (open === 0) await tx.update(memoryRecords).set({ status: "VERIFIED", verifiedBy: a.userId, verifiedAt: now }).where(eq(memoryRecords.id, keep.id));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "memory.conflict_resolve", resourceType: "memory_conflict", resourceId: c.id });
}

export const supersedeSchema = z.object({ recordId: z.string().uuid(), statement: z.string().trim().min(2).max(2000), sourceReference: z.string().trim().max(300).optional().transform((v) => v || null) });

/** Record an updated statement; the old one is kept as SUPERSEDED history. */
export async function supersedeMemory(tx: Tx, a: OrgActor, input: z.infer<typeof supersedeSchema>) {
  if (!hasPermission(a.role, "memory.write")) throw new AuthorizationError();
  const old = await loadReadable(tx, a, input.recordId);
  if (old.status === "SUPERSEDED") throw new UserError("This record is already superseded.");
  if (old.status === "DISPUTED") throw new UserError("Resolve the open conflict first.");
  const [rec] = await tx.insert(memoryRecords).values({
    orgId: a.orgId, kind: old.kind, subjectKey: old.subjectKey, statement: input.statement, provenance: "USER_PROVIDED", status: "UNVERIFIED",
    classification: old.classification, sourceReference: input.sourceReference, createdBy: a.userId,
  }).returning({ id: memoryRecords.id });
  await tx.update(memoryRecords).set({ status: "SUPERSEDED", supersededById: rec.id, supersededAt: new Date() }).where(eq(memoryRecords.id, old.id));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "memory.supersede", resourceType: "memory_record", resourceId: old.id });
}

export async function listMemory(tx: Tx, a: OrgActor, opts: { includeHistory?: boolean } = {}) {
  const verifier = alias(user, "verifier");
  return tx.select({
      id: memoryRecords.id, kind: memoryRecords.kind, subjectKey: memoryRecords.subjectKey, statement: memoryRecords.statement,
      provenance: memoryRecords.provenance, status: memoryRecords.status, classification: memoryRecords.classification,
      sourceReference: memoryRecords.sourceReference, sourcePassage: memoryRecords.sourcePassage, effectiveDate: memoryRecords.effectiveDate,
      createdAt: memoryRecords.createdAt, createdBy: memoryRecords.createdBy, authorName: user.name, verifiedAt: memoryRecords.verifiedAt, verifierName: verifier.name,
      supersededAt: memoryRecords.supersededAt,
    })
    .from(memoryRecords).innerJoin(user, eq(user.id, memoryRecords.createdBy)).leftJoin(verifier, eq(verifier.id, memoryRecords.verifiedBy))
    .where(and(eq(memoryRecords.orgId, a.orgId), memoryReadable(a), opts.includeHistory ? sql`true` : sql`${memoryRecords.status} <> 'SUPERSEDED'`))
    .orderBy(memoryRecords.subjectKey, desc(memoryRecords.createdAt)).limit(1000);
}

export async function listOpenConflicts(tx: Tx, a: OrgActor) {
  const rows = await tx.select().from(memoryConflicts).where(and(eq(memoryConflicts.orgId, a.orgId), eq(memoryConflicts.status, "OPEN"))).orderBy(desc(memoryConflicts.createdAt));
  const visible = [];
  for (const c of rows) {
    const recs = await tx.select().from(memoryRecords).where(inArray(memoryRecords.id, [c.existingRecordId, c.incomingRecordId]));
    if (recs.length === 2 && recs.every((r) => canReadClassified(a, r.classification, r.createdBy))) {
      visible.push({ ...c, records: recs.map((r) => ({ id: r.id, statement: r.statement, provenance: r.provenance, sourceReference: r.sourceReference, createdAt: r.createdAt })) });
    }
  }
  return visible;
}
