import "server-only";
import { and, asc, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/server/db/client";
import { sequential } from "@/server/db/sequential";
import {
  documents, matterDocuments, matterEvents, matterNotes, matterParticipants, matterTasks, matters, memberships, user,
} from "@/server/db/schema";
import { audit } from "@/server/audit/audit";
import { NotFoundError, UserError } from "@/server/actions";
import {
  AuthorizationError, CLASSIFICATIONS, canEditMatter, canManageMatterParticipants, canReadMatter, hasPermission,
  type Actor, type MatterAccessFacts,
} from "@/server/permissions/policy";
import { documentReadable, matterReadable } from "@/server/permissions/access-sql";

export { NotFoundError };

export type OrgActor = Actor & { orgId: string };

export const MATTER_TYPES = [
  "Commercial contract", "Employment", "Corporate", "Dispute / litigation", "Regulatory", "Intellectual property",
  "Data protection", "Real estate", "Financing", "Other",
] as const;
export const MATTER_STATUSES = ["INTAKE", "OPEN", "ON_HOLD", "CLOSED"] as const;
export const PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.");
const optionalDate = z.union([isoDate, z.literal("")]).transform((v) => v || null);

export const createMatterSchema = z.object({
  title: z.string().trim().min(3, "Enter at least 3 characters.").max(200),
  description: z.string().trim().max(5000).optional().transform((v) => v || null),
  matterType: z.enum(MATTER_TYPES),
  priority: z.enum(PRIORITIES).default("NORMAL"),
  classification: z.enum(CLASSIFICATIONS).default("RESTRICTED"),
  jurisdictionCode: z.string().trim().max(10).optional().transform((v) => v || null),
  counterparty: z.string().trim().max(200).optional().transform((v) => v || null),
  dueDate: optionalDate.optional().transform((v) => v ?? null),
});

async function event(tx: Tx, a: OrgActor, matterId: string, eventType: string, summary: string) {
  await tx.insert(matterEvents).values({ orgId: a.orgId, matterId, actorUserId: a.userId, eventType, summary });
}

export async function createMatter(tx: Tx, a: OrgActor, input: z.infer<typeof createMatterSchema>) {
  if (!hasPermission(a.role, "matters.create")) throw new AuthorizationError();
  // Serialise reference allocation per organisation.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"matter-ref:" + a.orgId}))`);
  const year = new Date().getUTCFullYear();
  const [{ n }] = await tx
    .select({ n: count() })
    .from(matters)
    .where(and(eq(matters.orgId, a.orgId), sql`${matters.reference} like ${`M-${year}-%`}`));
  const reference = `M-${year}-${String(n + 1).padStart(4, "0")}`;
  const [m] = await tx.insert(matters).values({ orgId: a.orgId, reference, createdBy: a.userId, ...input }).returning({ id: matters.id });
  await tx.insert(matterParticipants).values({ orgId: a.orgId, matterId: m.id, userId: a.userId, role: "LEAD", addedBy: a.userId });
  await event(tx, a, m.id, "created", `Matter ${reference} opened for intake`);
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "matter.create", resourceType: "matter", resourceId: m.id, metadata: { classification: input.classification } });
  return { id: m.id, reference };
}

export async function listMatters(tx: Tx, a: OrgActor, f: { status?: string; q?: string; mine?: boolean } = {}) {
  const conds = [eq(matters.orgId, a.orgId), matterReadable(a)];
  if (f.status && (MATTER_STATUSES as readonly string[]).includes(f.status)) conds.push(eq(matters.status, f.status as (typeof MATTER_STATUSES)[number]));
  if (f.q) {
    const like = `%${f.q.replace(/[%_\\]/g, (c) => "\\" + c)}%`;
    conds.push(or(ilike(matters.title, like), ilike(matters.reference, like), ilike(matters.counterparty, like))!);
  }
  if (f.mine) {
    conds.push(sql`exists (select 1 from ${matterParticipants} mp where mp.matter_id = ${matters.id} and mp.user_id = ${a.userId})`);
  }
  return tx
    .select({
      id: matters.id, reference: matters.reference, title: matters.title, matterType: matters.matterType,
      status: matters.status, priority: matters.priority, classification: matters.classification,
      dueDate: matters.dueDate, updatedAt: matters.updatedAt, counterparty: matters.counterparty,
    })
    .from(matters)
    .where(and(...conds))
    .orderBy(desc(matters.updatedAt))
    .limit(200);
}

async function loadFacts(tx: Tx, a: OrgActor, matterId: string) {
  const [m] = await tx.select().from(matters).where(and(eq(matters.id, matterId), eq(matters.orgId, a.orgId)));
  if (!m) throw new NotFoundError();
  const [p] = await tx
    .select({ role: matterParticipants.role, accessExpiresAt: matterParticipants.accessExpiresAt })
    .from(matterParticipants)
    .where(and(eq(matterParticipants.matterId, matterId), eq(matterParticipants.userId, a.userId)));
  const facts: MatterAccessFacts = { classification: m.classification, createdBy: m.createdBy, participation: p ?? null };
  return { m, facts };
}

/** Load a matter the actor may read. Unreadable matters are indistinguishable from missing ones. */
export async function getMatter(tx: Tx, a: OrgActor, matterId: string) {
  if (!z.string().uuid().safeParse(matterId).success) throw new NotFoundError();
  const { m, facts } = await loadFacts(tx, a, matterId);
  if (!canReadMatter(a, facts)) {
    await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "matter.read", resourceType: "matter", resourceId: matterId, result: "DENIED" });
    throw new NotFoundError();
  }
  return {
    matter: m,
    canEdit: canEditMatter(a, facts),
    canManageParticipants: canManageMatterParticipants(a, facts),
    myParticipation: facts.participation,
  };
}

async function requireEditable(tx: Tx, a: OrgActor, matterId: string) {
  const { m, facts } = await loadFacts(tx, a, matterId);
  if (!canReadMatter(a, facts)) throw new NotFoundError();
  if (!canEditMatter(a, facts)) throw new AuthorizationError("Only the matter lead or contributors can change this matter.");
  return m;
}

export async function getMatterDetail(tx: Tx, a: OrgActor, matterId: string) {
  const base = await getMatter(tx, a, matterId);
  const [participants, tasks, notes, events, docs] = await sequential([
    () => tx.select({
        id: matterParticipants.id, userId: matterParticipants.userId, role: matterParticipants.role,
        accessExpiresAt: matterParticipants.accessExpiresAt, name: user.name, email: user.email,
      })
      .from(matterParticipants).innerJoin(user, eq(user.id, matterParticipants.userId))
      .where(eq(matterParticipants.matterId, matterId)).orderBy(asc(matterParticipants.createdAt)),
    () => tx.select({
        id: matterTasks.id, title: matterTasks.title, status: matterTasks.status, dueDate: matterTasks.dueDate,
        assigneeUserId: matterTasks.assigneeUserId, assigneeName: user.name, completedAt: matterTasks.completedAt,
      })
      .from(matterTasks).leftJoin(user, eq(user.id, matterTasks.assigneeUserId))
      .where(eq(matterTasks.matterId, matterId)).orderBy(asc(matterTasks.status), asc(matterTasks.dueDate), asc(matterTasks.createdAt)),
    () => tx.select({ id: matterNotes.id, body: matterNotes.body, createdAt: matterNotes.createdAt, authorName: user.name })
      .from(matterNotes).innerJoin(user, eq(user.id, matterNotes.authorUserId))
      .where(eq(matterNotes.matterId, matterId)).orderBy(desc(matterNotes.createdAt)).limit(100),
    () => tx.select({ id: matterEvents.id, eventType: matterEvents.eventType, summary: matterEvents.summary, createdAt: matterEvents.createdAt, actorName: user.name })
      .from(matterEvents).leftJoin(user, eq(user.id, matterEvents.actorUserId))
      .where(eq(matterEvents.matterId, matterId)).orderBy(desc(matterEvents.createdAt)).limit(50),
    () => // Only documents the actor may read; linking never broadens access, () => and hidden links are not counted.
    tx.select({ id: documents.id, title: documents.title, documentType: documents.documentType, classification: documents.classification, updatedAt: documents.updatedAt })
      .from(matterDocuments).innerJoin(documents, eq(documents.id, matterDocuments.documentId))
      .where(and(eq(matterDocuments.matterId, matterId), documentReadable(a), eq(documents.status, "AVAILABLE")))
      .orderBy(desc(documents.updatedAt)),]);
  return { ...base, participants, tasks, notes, events, documents: docs };
}

export const statusSchema = z.object({
  matterId: z.string().uuid(),
  status: z.enum(MATTER_STATUSES),
  version: z.coerce.number().int().positive(),
});

export async function changeMatterStatus(tx: Tx, a: OrgActor, input: z.infer<typeof statusSchema>) {
  const m = await requireEditable(tx, a, input.matterId);
  if (m.status === input.status) return;
  const res = await tx
    .update(matters)
    .set({
      status: input.status,
      version: sql`${matters.version} + 1`,
      updatedAt: new Date(),
      closedAt: input.status === "CLOSED" ? new Date() : null,
    })
    .where(and(eq(matters.id, m.id), eq(matters.version, input.version)))
    .returning({ id: matters.id });
  if (res.length === 0) throw new UserError("This matter was changed by someone else. Refresh and try again.");
  await event(tx, a, m.id, "status", `Status changed from ${m.status.replace("_", " ").toLowerCase()} to ${input.status.replace("_", " ").toLowerCase()}`);
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "matter.status_change", resourceType: "matter", resourceId: m.id, metadata: { from: m.status, to: input.status } });
}

export const classificationSchema = z.object({ matterId: z.string().uuid(), classification: z.enum(CLASSIFICATIONS) });

export async function changeMatterClassification(tx: Tx, a: OrgActor, input: z.infer<typeof classificationSchema>) {
  const { m, facts } = await loadFacts(tx, a, input.matterId);
  if (!canReadMatter(a, facts)) throw new NotFoundError();
  if (!canManageMatterParticipants(a, facts)) throw new AuthorizationError("Only the matter lead can change confidentiality.");
  await tx.update(matters).set({ classification: input.classification, updatedAt: new Date(), version: sql`${matters.version} + 1` }).where(eq(matters.id, m.id));
  await event(tx, a, m.id, "classification", `Confidentiality changed to ${input.classification.toLowerCase()}`);
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "matter.classification_change", resourceType: "matter", resourceId: m.id, metadata: { from: m.classification, to: input.classification } });
}

export const participantSchema = z.object({
  matterId: z.string().uuid(),
  userId: z.string().min(1),
  role: z.enum(["LEAD", "CONTRIBUTOR", "OBSERVER", "EXTERNAL"]),
  accessExpiresAt: optionalDate.optional().transform((v) => v ?? null),
});

export async function addParticipant(tx: Tx, a: OrgActor, input: z.infer<typeof participantSchema>) {
  const { m, facts } = await loadFacts(tx, a, input.matterId);
  if (!canReadMatter(a, facts)) throw new NotFoundError();
  if (!canManageMatterParticipants(a, facts)) throw new AuthorizationError("Only the matter lead can manage participants.");
  const [target] = await tx
    .select({ role: memberships.role, name: user.name })
    .from(memberships).innerJoin(user, eq(user.id, memberships.userId))
    .where(and(eq(memberships.orgId, a.orgId), eq(memberships.userId, input.userId), eq(memberships.status, "ACTIVE")));
  if (!target) throw new UserError("That person is not an active member of this organisation.");
  if (target.role === "EXTERNAL_COUNSEL" && input.role !== "EXTERNAL") throw new UserError("External counsel can only be added with the External role.");
  if (target.role !== "EXTERNAL_COUNSEL" && input.role === "EXTERNAL") throw new UserError("The External role is reserved for external counsel.");
  if (target.role === "VIEWER" && input.role !== "OBSERVER") throw new UserError("Viewers can only be added as observers.");
  const expires = input.accessExpiresAt ? new Date(`${input.accessExpiresAt}T23:59:59Z`) : null;
  if (expires && expires.getTime() < Date.now()) throw new UserError("Access expiry must be in the future.");
  const res = await tx
    .insert(matterParticipants)
    .values({ orgId: a.orgId, matterId: m.id, userId: input.userId, role: input.role, accessExpiresAt: expires, addedBy: a.userId })
    .onConflictDoNothing()
    .returning({ id: matterParticipants.id });
  if (res.length === 0) throw new UserError("That person is already on this matter.");
  await event(tx, a, m.id, "participant", `${target.name} added as ${input.role.toLowerCase()}`);
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "matter.participant_add", resourceType: "matter", resourceId: m.id, metadata: { role: input.role, expires: Boolean(expires) } });
}

export async function removeParticipant(tx: Tx, a: OrgActor, matterId: string, participantId: string) {
  const { m, facts } = await loadFacts(tx, a, matterId);
  if (!canReadMatter(a, facts)) throw new NotFoundError();
  if (!canManageMatterParticipants(a, facts)) throw new AuthorizationError("Only the matter lead can manage participants.");
  const [p] = await tx.select().from(matterParticipants).where(and(eq(matterParticipants.id, participantId), eq(matterParticipants.matterId, m.id)));
  if (!p) throw new UserError("Participant not found.");
  if (p.role === "LEAD") {
    const [{ n }] = await tx.select({ n: count() }).from(matterParticipants).where(and(eq(matterParticipants.matterId, m.id), eq(matterParticipants.role, "LEAD")));
    if (n <= 1) throw new UserError("A matter must keep at least one lead.");
  }
  await tx.delete(matterParticipants).where(eq(matterParticipants.id, p.id));
  await event(tx, a, m.id, "participant", "A participant was removed");
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "matter.participant_remove", resourceType: "matter", resourceId: m.id });
}

export const taskSchema = z.object({
  matterId: z.string().uuid(),
  title: z.string().trim().min(2).max(300),
  dueDate: optionalDate.optional().transform((v) => v ?? null),
  assigneeUserId: z.string().optional().transform((v) => v || null),
});

export async function addTask(tx: Tx, a: OrgActor, input: z.infer<typeof taskSchema>) {
  const m = await requireEditable(tx, a, input.matterId);
  if (input.assigneeUserId) {
    const [p] = await tx.select({ id: matterParticipants.id }).from(matterParticipants)
      .where(and(eq(matterParticipants.matterId, m.id), eq(matterParticipants.userId, input.assigneeUserId)));
    if (!p) throw new UserError("Tasks can only be assigned to matter participants.");
  }
  await tx.insert(matterTasks).values({ orgId: a.orgId, matterId: m.id, title: input.title, dueDate: input.dueDate, assigneeUserId: input.assigneeUserId, createdBy: a.userId });
  await event(tx, a, m.id, "task", "Task added");
  await tx.update(matters).set({ updatedAt: new Date() }).where(eq(matters.id, m.id));
}

export async function setTaskStatus(tx: Tx, a: OrgActor, matterId: string, taskId: string, done: boolean) {
  const m = await requireEditable(tx, a, matterId);
  const res = await tx.update(matterTasks)
    .set({ status: done ? "DONE" : "TODO", completedAt: done ? new Date() : null, completedBy: done ? a.userId : null })
    .where(and(eq(matterTasks.id, taskId), eq(matterTasks.matterId, m.id)))
    .returning({ title: matterTasks.title });
  if (res.length === 0) throw new UserError("Task not found.");
  await event(tx, a, m.id, "task", done ? "Task completed" : "Task reopened");
}

export const noteSchema = z.object({ matterId: z.string().uuid(), body: z.string().trim().min(1).max(10000) });

export async function addNote(tx: Tx, a: OrgActor, input: z.infer<typeof noteSchema>) {
  const m = await requireEditable(tx, a, input.matterId);
  await tx.insert(matterNotes).values({ orgId: a.orgId, matterId: m.id, body: input.body, authorUserId: a.userId });
  await event(tx, a, m.id, "note", "Note added");
  await tx.update(matters).set({ updatedAt: new Date() }).where(eq(matters.id, m.id));
}

/** Members who could be added as participants (active members not yet on the matter). */
export async function candidateParticipants(tx: Tx, a: OrgActor, matterId: string) {
  return tx
    .select({ userId: memberships.userId, name: user.name, email: user.email, role: memberships.role })
    .from(memberships).innerJoin(user, eq(user.id, memberships.userId))
    .where(and(
      eq(memberships.orgId, a.orgId), eq(memberships.status, "ACTIVE"),
      sql`not exists (select 1 from ${matterParticipants} mp where mp.matter_id = ${matterId} and mp.user_id = ${memberships.userId})`,
    ))
    .orderBy(asc(user.name));
}

export async function readableMatterOptions(tx: Tx, a: OrgActor) {
  return tx.select({ id: matters.id, reference: matters.reference, title: matters.title })
    .from(matters).where(and(eq(matters.orgId, a.orgId), matterReadable(a), inArray(matters.status, ["INTAKE", "OPEN", "ON_HOLD"])))
    .orderBy(desc(matters.updatedAt)).limit(200);
}
