import "server-only";
import { and, asc, desc, eq, isNull, max, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/server/db/client";
import { playbookPositions, playbookVersions, playbooks, user } from "@/server/db/schema";
import { audit } from "@/server/audit/audit";
import { UserError } from "@/server/actions";
import { AuthorizationError, hasPermission } from "@/server/permissions/policy";
import { NotFoundError, type OrgActor } from "./matters";

/**
 * Playbooks capture the organisation's negotiation PREFERENCES. They are not
 * legal requirements and not legal advice. Activated versions are immutable
 * (enforced by database triggers); revisions create a new draft version.
 */
export const CONTRACT_TYPES = [
  "Non-disclosure agreement", "Master services agreement", "Software / SaaS subscription", "Data processing agreement",
  "Supply / procurement", "Distribution / reseller", "Employment", "Consulting / contractor", "Licence", "Lease", "Other",
] as const;

export const CLAUSE_TYPES = [
  "Limitation of liability", "Indemnity", "Confidentiality", "Term and termination", "Renewal", "Payment terms",
  "Intellectual property", "Data protection", "Warranties", "Governing law", "Dispute resolution", "Assignment",
  "Non-solicitation", "Insurance", "Audit rights", "Service levels", "Other",
] as const;

export const createPlaybookSchema = z.object({
  name: z.string().trim().min(2).max(160),
  contractType: z.enum(CONTRACT_TYPES),
  description: z.string().trim().max(2000).optional().transform((v) => v || null),
});

export async function createPlaybook(tx: Tx, a: OrgActor, input: z.infer<typeof createPlaybookSchema>) {
  if (!hasPermission(a.role, "playbooks.edit")) throw new AuthorizationError();
  const [p] = await tx.insert(playbooks).values({ orgId: a.orgId, createdBy: a.userId, ...input }).returning({ id: playbooks.id });
  await tx.insert(playbookVersions).values({ orgId: a.orgId, playbookId: p.id, versionNumber: 1, createdBy: a.userId, changeSummary: "Initial draft" });
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "playbook.create", resourceType: "playbook", resourceId: p.id });
  return p;
}

export async function listPlaybooks(tx: Tx, a: OrgActor) {
  return tx.select({
      id: playbooks.id, name: playbooks.name, contractType: playbooks.contractType, createdAt: playbooks.createdAt,
      activeVersion: sql<number | null>`(select version_number from playbook_versions v where v.playbook_id = playbooks.id and v.status = 'ACTIVE')`,
      hasDraft: sql<boolean>`exists (select 1 from playbook_versions v where v.playbook_id = playbooks.id and v.status = 'DRAFT')`,
      positions: sql<number>`(select count(*)::int from playbook_positions pp join playbook_versions v on v.id = pp.version_id where v.playbook_id = playbooks.id and v.status = 'ACTIVE')`,
    })
    .from(playbooks).where(and(eq(playbooks.orgId, a.orgId), isNull(playbooks.archivedAt))).orderBy(asc(playbooks.name));
}

export async function getPlaybook(tx: Tx, a: OrgActor, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw new NotFoundError();
  const [p] = await tx.select().from(playbooks).where(and(eq(playbooks.id, id), eq(playbooks.orgId, a.orgId)));
  if (!p) throw new NotFoundError();
  const versions = await tx.select({
      id: playbookVersions.id, versionNumber: playbookVersions.versionNumber, status: playbookVersions.status,
      changeSummary: playbookVersions.changeSummary, createdAt: playbookVersions.createdAt, activatedAt: playbookVersions.activatedAt,
      activatedByName: sql<string | null>`(select name from "user" u where u.id = playbook_versions.activated_by)`, createdByName: user.name,
    })
    .from(playbookVersions).innerJoin(user, eq(user.id, playbookVersions.createdBy))
    .where(eq(playbookVersions.playbookId, p.id)).orderBy(desc(playbookVersions.versionNumber));
  const positions = await tx.select().from(playbookPositions)
    .where(sql`${playbookPositions.versionId} in (select id from playbook_versions where playbook_id = ${p.id})`)
    .orderBy(asc(playbookPositions.sortOrder), asc(playbookPositions.clauseType));
  return { playbook: p, versions, positions };
}

async function draftVersion(tx: Tx, a: OrgActor, versionId: string) {
  const [v] = await tx.select().from(playbookVersions).where(and(eq(playbookVersions.id, versionId), eq(playbookVersions.orgId, a.orgId)));
  if (!v) throw new NotFoundError();
  if (v.status !== "DRAFT") throw new UserError("Activated versions cannot be edited. Create a new revision instead.");
  return v;
}

export const positionSchema = z.object({
  versionId: z.string().uuid(),
  clauseType: z.enum(CLAUSE_TYPES),
  preferredPosition: z.string().trim().min(3).max(4000),
  fallbackPosition: z.string().trim().max(4000).optional().transform((v) => v || null),
  walkAwayPosition: z.string().trim().max(4000).optional().transform((v) => v || null),
  guidance: z.string().trim().max(4000).optional().transform((v) => v || null),
});

export async function addPosition(tx: Tx, a: OrgActor, input: z.infer<typeof positionSchema>) {
  if (!hasPermission(a.role, "playbooks.edit")) throw new AuthorizationError();
  const v = await draftVersion(tx, a, input.versionId);
  const [{ n }] = await tx.select({ n: max(playbookPositions.sortOrder) }).from(playbookPositions).where(eq(playbookPositions.versionId, v.id));
  await tx.insert(playbookPositions).values({ orgId: a.orgId, ...input, sortOrder: (n ?? 0) + 1 });
}

export async function removePosition(tx: Tx, a: OrgActor, versionId: string, positionId: string) {
  if (!hasPermission(a.role, "playbooks.edit")) throw new AuthorizationError();
  await draftVersion(tx, a, versionId);
  await tx.delete(playbookPositions).where(and(eq(playbookPositions.id, positionId), eq(playbookPositions.versionId, versionId)));
}

export async function activateVersion(tx: Tx, a: OrgActor, versionId: string) {
  if (!hasPermission(a.role, "playbooks.activate")) throw new AuthorizationError("Only legal administrators can activate playbooks.");
  const v = await draftVersion(tx, a, versionId);
  const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(playbookPositions).where(eq(playbookPositions.versionId, v.id));
  if (n === 0) throw new UserError("Add at least one clause position before activating.");
  const now = new Date();
  await tx.update(playbookVersions).set({ status: "SUPERSEDED", supersededAt: now })
    .where(and(eq(playbookVersions.playbookId, v.playbookId), eq(playbookVersions.status, "ACTIVE")));
  await tx.update(playbookVersions).set({ status: "ACTIVE", activatedAt: now, activatedBy: a.userId }).where(eq(playbookVersions.id, v.id));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "playbook.activate", resourceType: "playbook_version", resourceId: v.id, metadata: { version: v.versionNumber } });
}

/** Create a new DRAFT revision copying the latest version's positions. */
export async function createRevision(tx: Tx, a: OrgActor, playbookId: string, changeSummary: string) {
  if (!hasPermission(a.role, "playbooks.edit")) throw new AuthorizationError();
  const [p] = await tx.select().from(playbooks).where(and(eq(playbooks.id, playbookId), eq(playbooks.orgId, a.orgId)));
  if (!p) throw new NotFoundError();
  const [draft] = await tx.select({ id: playbookVersions.id }).from(playbookVersions).where(and(eq(playbookVersions.playbookId, p.id), eq(playbookVersions.status, "DRAFT")));
  if (draft) throw new UserError("A draft revision already exists.");
  const [latest] = await tx.select().from(playbookVersions).where(eq(playbookVersions.playbookId, p.id)).orderBy(desc(playbookVersions.versionNumber)).limit(1);
  const [nv] = await tx.insert(playbookVersions).values({
    orgId: a.orgId, playbookId: p.id, versionNumber: (latest?.versionNumber ?? 0) + 1, createdBy: a.userId, changeSummary: changeSummary || null,
  }).returning({ id: playbookVersions.id });
  if (latest) {
    const src = await tx.select().from(playbookPositions).where(eq(playbookPositions.versionId, latest.id));
    for (const s of src) {
      await tx.insert(playbookPositions).values({
        orgId: a.orgId, versionId: nv.id, clauseType: s.clauseType, preferredPosition: s.preferredPosition,
        fallbackPosition: s.fallbackPosition, walkAwayPosition: s.walkAwayPosition, guidance: s.guidance, sortOrder: s.sortOrder,
      });
    }
  }
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "playbook.revise", resourceType: "playbook", resourceId: p.id });
  return nv;
}
