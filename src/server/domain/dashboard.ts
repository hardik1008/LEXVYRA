import "server-only";
import { and, asc, count, desc, eq, inArray, lte, sql } from "drizzle-orm";
import type { Tx } from "@/server/db/client";
import { sequential } from "@/server/db/sequential";
import {
  approvalPolicyVersions, companyProfiles, corporateEntities, invitations, matterEvents, matterTasks, matters, memberships, obligations, organizations, playbookVersions,
} from "@/server/db/schema";
import { audit } from "@/server/audit/audit";
import { AuthorizationError, hasPermission } from "@/server/permissions/policy";
import { matterReadable } from "@/server/permissions/access-sql";
import { listRequests } from "./approvals";
import { obligationReadable } from "./obligations";
import type { OrgActor } from "./matters";

export async function homeData(tx: Tx, a: OrgActor) {
  const horizon = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const [myTasks, obligationsDue, myMatters, activity, approvals] = await sequential([
    () => tx.select({ id: matterTasks.id, title: matterTasks.title, dueDate: matterTasks.dueDate, matterId: matters.id, reference: matters.reference })
      .from(matterTasks).innerJoin(matters, eq(matters.id, matterTasks.matterId))
      .where(and(eq(matterTasks.orgId, a.orgId), eq(matterTasks.assigneeUserId, a.userId), eq(matterTasks.status, "TODO"), matterReadable(a)))
      .orderBy(sql`${matterTasks.dueDate} asc nulls last`).limit(8),
    () => hasPermission(a.role, "obligations.read")
      ? tx.select({ id: obligations.id, title: obligations.title, dueDate: obligations.dueDate, obligationType: obligations.obligationType })
          .from(obligations).where(and(eq(obligations.orgId, a.orgId), eq(obligations.status, "OPEN"), lte(obligations.dueDate, horizon), obligationReadable(a)))
          .orderBy(asc(obligations.dueDate)).limit(8)
      : Promise.resolve([]),
    () => tx.select({ id: matters.id, title: matters.title, reference: matters.reference, status: matters.status, updatedAt: matters.updatedAt })
      .from(matters)
      .where(and(eq(matters.orgId, a.orgId), inArray(matters.status, ["INTAKE", "OPEN", "ON_HOLD"]),
        sql`exists (select 1 from matter_participants mp where mp.matter_id = ${matters.id} and mp.user_id = ${a.userId} and (mp.access_expires_at is null or mp.access_expires_at > now()))`))
      .orderBy(desc(matters.updatedAt)).limit(6),
    () => tx.select({ id: matterEvents.id, summary: matterEvents.summary, createdAt: matterEvents.createdAt, matterId: matters.id, reference: matters.reference })
      .from(matterEvents).innerJoin(matters, eq(matters.id, matterEvents.matterId))
      .where(and(eq(matterEvents.orgId, a.orgId), matterReadable(a)))
      .orderBy(desc(matterEvents.createdAt)).limit(8),
    () => hasPermission(a.role, "approvals.read") || hasPermission(a.role, "approvals.request") ? listRequests(tx, a) : Promise.resolve([]),]);
  return { myTasks, obligationsDue, myMatters, activity, awaitingMe: approvals.filter((r) => r.actionable).slice(0, 6) };
}

export async function setupChecklist(tx: Tx, a: OrgActor) {
  const [[profile], [ent], [members], [pending], [pb], [pol], [org]] = await sequential([
    () => tx.select({ legalName: companyProfiles.legalName }).from(companyProfiles).where(eq(companyProfiles.orgId, a.orgId)),
    () => tx.select({ n: count() }).from(corporateEntities).where(eq(corporateEntities.orgId, a.orgId)),
    () => tx.select({ n: count() }).from(memberships).where(and(eq(memberships.orgId, a.orgId), eq(memberships.status, "ACTIVE"))),
    () => tx.select({ n: count() }).from(invitations).where(and(eq(invitations.orgId, a.orgId), eq(invitations.status, "PENDING"))),
    () => tx.select({ n: count() }).from(playbookVersions).where(and(eq(playbookVersions.orgId, a.orgId), eq(playbookVersions.status, "ACTIVE"))),
    () => tx.select({ n: count() }).from(approvalPolicyVersions).where(and(eq(approvalPolicyVersions.orgId, a.orgId), eq(approvalPolicyVersions.status, "ACTIVE"))),
    () => tx.select({ done: organizations.onboardingCompletedAt }).from(organizations).where(eq(organizations.id, a.orgId)),]);
  return {
    completedAt: org?.done ?? null,
    steps: [
      { key: "profile", label: "Complete the company profile", done: Boolean(profile?.legalName), href: "/entities/profile" },
      { key: "entity", label: "Add your legal entities", done: ent.n > 0, href: "/entities" },
      { key: "team", label: "Invite your team", done: members.n > 1 || pending.n > 0, href: "/settings/members" },
      { key: "playbook", label: "Activate a contract playbook", done: pb.n > 0, href: "/playbooks" },
      { key: "policy", label: "Activate an approval policy", done: pol.n > 0, href: "/approvals/policies" },
    ],
  };
}

export async function completeOnboarding(tx: Tx, a: OrgActor) {
  if (!hasPermission(a.role, "org.manage")) throw new AuthorizationError();
  await tx.update(organizations).set({ onboardingCompletedAt: new Date() }).where(eq(organizations.id, a.orgId));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "organization.onboarding_complete", resourceType: "organization", resourceId: a.orgId });
}
