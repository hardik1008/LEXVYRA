import "server-only";
import { and, asc, desc, eq, gt, inArray, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/server/db/client";
import {
  approvalDecisions, approvalDelegations, approvalPolicies, approvalPolicyVersions, approvalRequests, matterParticipants, matters, memberships, user,
} from "@/server/db/schema";
import { audit } from "@/server/audit/audit";
import { UserError } from "@/server/actions";
import { AuthorizationError, canReadMatter, hasPermission, type Role } from "@/server/permissions/policy";
import { NotFoundError, type OrgActor } from "./matters";
import {
  evaluatePolicy, factsSchema, outcome, policyDefinitionSchema, resolveApprovers, ruleForApprover,
  type Decision, type PolicyDefinition,
} from "./policy-engine";

export const TRIGGERS = ["CONTRACT_EXECUTION", "MATTER_CLOSURE", "EXTERNAL_DOCUMENT_SHARE", "OUTSIDE_COUNSEL_ENGAGEMENT", "SETTLEMENT", "GENERAL"] as const;

const definitionField = z.string().max(20000).transform((s, ctx) => {
  try {
    return JSON.parse(s) as unknown;
  } catch {
    ctx.addIssue({ code: "custom", message: "Invalid policy definition." });
    return z.NEVER;
  }
}).pipe(policyDefinitionSchema);

export const createPolicySchema = z.object({
  name: z.string().trim().min(2).max(160),
  trigger: z.enum(TRIGGERS),
  description: z.string().trim().max(2000).optional().transform((v) => v || null),
  definition: definitionField,
});

async function assertNamedApproversAreMembers(tx: Tx, a: OrgActor, def: PolicyDefinition) {
  const ids = def.approvers.flatMap((r) => (r.kind === "user" ? [r.userId] : []));
  if (!ids.length) return;
  const found = await tx.select({ id: memberships.userId }).from(memberships)
    .where(and(eq(memberships.orgId, a.orgId), eq(memberships.status, "ACTIVE"), inArray(memberships.userId, ids)));
  if (found.length !== new Set(ids).size) throw new UserError("Every named approver must be an active member.");
}

export async function createPolicy(tx: Tx, a: OrgActor, input: z.infer<typeof createPolicySchema>) {
  if (!hasPermission(a.role, "policies.edit")) throw new AuthorizationError();
  await assertNamedApproversAreMembers(tx, a, input.definition);
  const [p] = await tx.insert(approvalPolicies).values({ orgId: a.orgId, name: input.name, trigger: input.trigger, description: input.description, createdBy: a.userId }).returning({ id: approvalPolicies.id });
  await tx.insert(approvalPolicyVersions).values({ orgId: a.orgId, policyId: p.id, versionNumber: 1, definition: input.definition, createdBy: a.userId });
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "policy.create", resourceType: "approval_policy", resourceId: p.id });
  return p;
}

export const reviseSchema = z.object({ policyId: z.string().uuid(), definition: definitionField });

/** Create a new DRAFT version, or replace the definition of the existing draft. */
export async function savePolicyDraft(tx: Tx, a: OrgActor, input: z.infer<typeof reviseSchema>) {
  if (!hasPermission(a.role, "policies.edit")) throw new AuthorizationError();
  const [p] = await tx.select().from(approvalPolicies).where(and(eq(approvalPolicies.id, input.policyId), eq(approvalPolicies.orgId, a.orgId)));
  if (!p) throw new NotFoundError();
  await assertNamedApproversAreMembers(tx, a, input.definition);
  const [draft] = await tx.select().from(approvalPolicyVersions).where(and(eq(approvalPolicyVersions.policyId, p.id), eq(approvalPolicyVersions.status, "DRAFT")));
  if (draft) {
    await tx.update(approvalPolicyVersions).set({ definition: input.definition }).where(eq(approvalPolicyVersions.id, draft.id));
  } else {
    const [{ n }] = await tx.select({ n: sql<number>`coalesce(max(version_number),0)::int` }).from(approvalPolicyVersions).where(eq(approvalPolicyVersions.policyId, p.id));
    await tx.insert(approvalPolicyVersions).values({ orgId: a.orgId, policyId: p.id, versionNumber: n + 1, definition: input.definition, createdBy: a.userId });
  }
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "policy.draft_save", resourceType: "approval_policy", resourceId: p.id });
}

export async function activatePolicyVersion(tx: Tx, a: OrgActor, versionId: string) {
  if (!hasPermission(a.role, "policies.activate")) throw new AuthorizationError("You cannot activate approval policies.");
  const [v] = await tx.select().from(approvalPolicyVersions).where(and(eq(approvalPolicyVersions.id, versionId), eq(approvalPolicyVersions.orgId, a.orgId)));
  if (!v) throw new NotFoundError();
  if (v.status !== "DRAFT") throw new UserError("Only draft versions can be activated.");
  const def = policyDefinitionSchema.safeParse(v.definition);
  if (!def.success) throw new UserError("This draft is invalid and cannot be activated.");
  if (def.data.approvers.some((r) => r.kind === "user" && r.userId === a.userId) && def.data.approvers.length === 1)
    throw new UserError("A policy whose only approver is yourself cannot be activated by you.");
  const now = new Date();
  await tx.update(approvalPolicyVersions).set({ status: "SUPERSEDED", supersededAt: now })
    .where(and(eq(approvalPolicyVersions.policyId, v.policyId), eq(approvalPolicyVersions.status, "ACTIVE")));
  await tx.update(approvalPolicyVersions).set({ status: "ACTIVE", activatedAt: now, activatedBy: a.userId }).where(eq(approvalPolicyVersions.id, v.id));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "policy.activate", resourceType: "approval_policy_version", resourceId: v.id, metadata: { version: v.versionNumber } });
}

export async function listPolicies(tx: Tx, a: OrgActor) {
  return tx.select({
      id: approvalPolicies.id, name: approvalPolicies.name, trigger: approvalPolicies.trigger, description: approvalPolicies.description,
      activeVersionId: sql<string | null>`(select id from approval_policy_versions v where v.policy_id = approval_policies.id and v.status = 'ACTIVE')`,
      activeVersion: sql<number | null>`(select version_number from approval_policy_versions v where v.policy_id = approval_policies.id and v.status = 'ACTIVE')`,
      activeDefinition: sql<unknown>`(select definition from approval_policy_versions v where v.policy_id = approval_policies.id and v.status = 'ACTIVE')`,
      draftVersionId: sql<string | null>`(select id from approval_policy_versions v where v.policy_id = approval_policies.id and v.status = 'DRAFT')`,
      draftDefinition: sql<unknown>`(select definition from approval_policy_versions v where v.policy_id = approval_policies.id and v.status = 'DRAFT')`,
      draftVersion: sql<number | null>`(select version_number from approval_policy_versions v where v.policy_id = approval_policies.id and v.status = 'DRAFT')`,
    })
    .from(approvalPolicies).where(and(eq(approvalPolicies.orgId, a.orgId), isNull(approvalPolicies.archivedAt))).orderBy(asc(approvalPolicies.name));
}

async function activeMembers(tx: Tx, orgId: string) {
  return tx.select({ userId: memberships.userId, role: memberships.role }).from(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "ACTIVE")));
}

const factsField = z.string().max(4000).transform((s, ctx) => {
  try {
    return JSON.parse(s) as unknown;
  } catch {
    ctx.addIssue({ code: "custom", message: "Invalid facts." });
    return z.NEVER;
  }
}).pipe(factsSchema);

export const requestSchema = z.object({
  policyId: z.string().uuid(),
  title: z.string().trim().min(3).max(200),
  summary: z.string().trim().max(4000).optional().transform((v) => v || null),
  matterId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  facts: factsField,
});

export async function createRequest(tx: Tx, a: OrgActor, input: z.infer<typeof requestSchema>) {
  if (!hasPermission(a.role, "approvals.request")) throw new AuthorizationError();
  const [v] = await tx.select().from(approvalPolicyVersions)
    .where(and(eq(approvalPolicyVersions.policyId, input.policyId), eq(approvalPolicyVersions.orgId, a.orgId), eq(approvalPolicyVersions.status, "ACTIVE")));
  if (!v) throw new UserError("This policy has no active version.");
  const ev = evaluatePolicy(v.definition, input.facts);
  if (ev.status === "ERROR") throw new UserError(ev.reason);
  if (ev.status === "NOT_APPLICABLE") throw new UserError("These facts do not meet this policy's conditions, so it does not require approval.");
  const def = policyDefinitionSchema.parse(v.definition);
  const resolved = resolveApprovers(def, await activeMembers(tx, a.orgId), a.userId);
  if (!resolved.ok) throw new UserError(`Approval cannot be routed: ${resolved.reason}`);
  if (input.matterId) {
    const [m] = await tx.select().from(matters).where(and(eq(matters.id, input.matterId), eq(matters.orgId, a.orgId)));
    const [p] = m ? await tx.select({ role: matterParticipants.role, accessExpiresAt: matterParticipants.accessExpiresAt }).from(matterParticipants)
      .where(and(eq(matterParticipants.matterId, m.id), eq(matterParticipants.userId, a.userId))) : [];
    if (!m || !canReadMatter(a, { classification: m.classification, createdBy: m.createdBy, participation: p ?? null })) throw new UserError("Matter not found.");
  }
  const [r] = await tx.insert(approvalRequests).values({
    orgId: a.orgId, policyVersionId: v.id, matterId: input.matterId, title: input.title, summary: input.summary,
    facts: input.facts, requirements: def, requestedBy: a.userId,
    dueAt: def.slaHours ? new Date(Date.now() + def.slaHours * 3600_000) : null,
  }).returning({ id: approvalRequests.id });
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "approval.request", resourceType: "approval_request", resourceId: r.id, metadata: { policyVersionId: v.id } });
  return r;
}

type DecisionRow = { approverUserId: string; onBehalfOfUserId: string | null; approverRole: Role; decision: "APPROVE" | "REJECT" };

/** Replays decisions in order. A delegated decision counts as the delegator's (their identity and role). */
function replay(def: PolicyDefinition, rows: DecisionRow[]): Decision[] {
  const out: Decision[] = [];
  for (const r of rows) {
    const uid = r.onBehalfOfUserId ?? r.approverUserId;
    out.push({ approverUserId: uid, decision: r.decision, satisfiesRule: ruleForApprover(def, { userId: uid, role: r.approverRole }, out) });
  }
  return out;
}

/** Who the actor may currently decide for: themselves, plus anyone with an active delegation to them. */
async function authorities(tx: Tx, a: OrgActor): Promise<{ userId: string; role: Role; name: string | null; delegated: boolean }[]> {
  const now = new Date();
  const rows = await tx.select({ userId: approvalDelegations.delegatorUserId, role: memberships.role, name: user.name })
    .from(approvalDelegations)
    .innerJoin(memberships, and(eq(memberships.orgId, approvalDelegations.orgId), eq(memberships.userId, approvalDelegations.delegatorUserId), eq(memberships.status, "ACTIVE")))
    .innerJoin(user, eq(user.id, approvalDelegations.delegatorUserId))
    .where(and(eq(approvalDelegations.orgId, a.orgId), eq(approvalDelegations.delegateUserId, a.userId), isNull(approvalDelegations.revokedAt),
      lte(approvalDelegations.startsAt, now), gt(approvalDelegations.endsAt, now)));
  const seen = new Set<string>();
  return [{ userId: a.userId, role: a.role, name: null, delegated: false }, ...rows.filter((r) => !seen.has(r.userId) && seen.add(r.userId)).map((r) => ({ ...r, delegated: true }))];
}

/** Authorities the actor could use on this request right now (pure over loaded data). */
function usableAuthorities(def: PolicyDefinition, req: { status: string; requestedBy: string }, rows: DecisionRow[], auths: Awaited<ReturnType<typeof authorities>>, actorId: string) {
  if (req.status !== "PENDING" || req.requestedBy === actorId) return [];
  if (rows.some((r) => r.approverUserId === actorId)) return []; // one decision per person
  const decided = new Set(rows.map((r) => r.onBehalfOfUserId ?? r.approverUserId));
  const ds = replay(def, rows);
  return auths.filter((x) => x.userId !== req.requestedBy && !decided.has(x.userId) && ruleForApprover(def, { userId: x.userId, role: x.role }, ds) !== null);
}

export const decideSchema = z.object({
  requestId: z.string().uuid(),
  decision: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().trim().min(3, "Record a reason for your decision.").max(2000),
  onBehalfOf: z.string().max(100).optional().transform((v) => v || null),
});

export async function decide(tx: Tx, a: OrgActor, input: Omit<z.infer<typeof decideSchema>, "onBehalfOf"> & { onBehalfOf?: string | null }) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"approval:" + input.requestId}))`);
  const [req] = await tx.select().from(approvalRequests).where(and(eq(approvalRequests.id, input.requestId), eq(approvalRequests.orgId, a.orgId)));
  if (!req) throw new NotFoundError();
  if (req.status !== "PENDING") throw new UserError("This request has already been resolved.");
  if (req.requestedBy === a.userId) throw new AuthorizationError("You cannot decide on your own request.");
  const def = policyDefinitionSchema.parse(req.requirements);
  const prior = await tx.select({ approverUserId: approvalDecisions.approverUserId, onBehalfOfUserId: approvalDecisions.onBehalfOfUserId, approverRole: approvalDecisions.approverRole, decision: approvalDecisions.decision })
    .from(approvalDecisions).where(eq(approvalDecisions.requestId, req.id)).orderBy(asc(approvalDecisions.createdAt));
  if (prior.some((p) => p.approverUserId === a.userId)) throw new UserError("You have already recorded a decision.");
  const target = input.onBehalfOf ?? a.userId;
  const authority = (await authorities(tx, a)).find((x) => x.userId === target);
  if (!authority) throw new AuthorizationError("You do not hold an active delegation from that person.");
  if (target === req.requestedBy) throw new AuthorizationError("A delegate cannot approve on behalf of the requester.");
  if (prior.some((p) => (p.onBehalfOfUserId ?? p.approverUserId) === target)) throw new UserError("A decision has already been recorded for that approver.");
  const decisions = replay(def, prior);
  const rule = ruleForApprover(def, { userId: target, role: authority.role }, decisions);
  if (rule === null) throw new AuthorizationError(authority.delegated ? "That person is not a required approver for this request." : "You are not a required approver for this request.");
  await tx.insert(approvalDecisions).values({
    orgId: a.orgId, requestId: req.id, policyVersionId: req.policyVersionId, approverUserId: a.userId, approverRole: authority.role,
    onBehalfOfUserId: authority.delegated ? target : null, decision: input.decision, reason: input.reason,
  });
  const result = outcome(def, [...decisions, { approverUserId: target, decision: input.decision, satisfiesRule: rule }]);
  if (result !== "PENDING") await tx.update(approvalRequests).set({ status: result, resolvedAt: new Date() }).where(eq(approvalRequests.id, req.id));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "approval.decide", resourceType: "approval_request", resourceId: req.id, metadata: { decision: input.decision, outcome: result, policyVersionId: req.policyVersionId, ...(authority.delegated ? { onBehalfOf: target } : {}) } });
  return result;
}

export async function cancelRequest(tx: Tx, a: OrgActor, requestId: string) {
  const res = await tx.update(approvalRequests).set({ status: "CANCELLED", resolvedAt: new Date() })
    .where(and(eq(approvalRequests.id, requestId), eq(approvalRequests.orgId, a.orgId), eq(approvalRequests.requestedBy, a.userId), eq(approvalRequests.status, "PENDING")))
    .returning({ id: approvalRequests.id });
  if (!res.length) throw new UserError("Only a pending request you created can be cancelled.");
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "approval.cancel", resourceType: "approval_request", resourceId: requestId });
}

/** Requests visible to the actor: own requests, ones they can decide, and (with approvals.read) others whose matter they can read. */
export async function listRequests(tx: Tx, a: OrgActor) {
  const rows = await tx.select({
      id: approvalRequests.id, title: approvalRequests.title, status: approvalRequests.status, createdAt: approvalRequests.createdAt,
      resolvedAt: approvalRequests.resolvedAt, requestedBy: approvalRequests.requestedBy, requesterName: user.name,
      requirements: approvalRequests.requirements, matterId: approvalRequests.matterId, policyName: approvalPolicies.name,
      policyVersion: approvalPolicyVersions.versionNumber, dueAt: approvalRequests.dueAt, escalatedAt: approvalRequests.escalatedAt,
    })
    .from(approvalRequests)
    .innerJoin(user, eq(user.id, approvalRequests.requestedBy))
    .innerJoin(approvalPolicyVersions, eq(approvalPolicyVersions.id, approvalRequests.policyVersionId))
    .innerJoin(approvalPolicies, eq(approvalPolicies.id, approvalPolicyVersions.policyId))
    .where(eq(approvalRequests.orgId, a.orgId))
    .orderBy(desc(approvalRequests.createdAt)).limit(300);
  const decided = await tx.select({ requestId: approvalDecisions.requestId, approverUserId: approvalDecisions.approverUserId, onBehalfOfUserId: approvalDecisions.onBehalfOfUserId, approverRole: approvalDecisions.approverRole, decision: approvalDecisions.decision, createdAt: approvalDecisions.createdAt })
    .from(approvalDecisions).where(eq(approvalDecisions.orgId, a.orgId)).orderBy(asc(approvalDecisions.createdAt));
  const auths = await authorities(tx, a);
  const now = Date.now();
  const out = [];
  for (const r of rows) {
    const def = policyDefinitionSchema.safeParse(r.requirements);
    if (!def.success) continue;
    const mine = decided.filter((d) => d.requestId === r.id);
    const ds = replay(def.data, mine);
    const actAs = usableAuthorities(def.data, r, mine, auths, a.userId).map((x) => ({ userId: x.userId, name: x.name, delegated: x.delegated }));
    const actionable = actAs.length > 0;
    let visible = r.requestedBy === a.userId || actionable || mine.some((d) => d.approverUserId === a.userId);
    if (!visible && hasPermission(a.role, "approvals.read") && a.role !== "EXTERNAL_COUNSEL") {
      if (!r.matterId) visible = true;
      else {
        const [m] = await tx.select().from(matters).where(eq(matters.id, r.matterId));
        const [p] = await tx.select({ role: matterParticipants.role, accessExpiresAt: matterParticipants.accessExpiresAt }).from(matterParticipants)
          .where(and(eq(matterParticipants.matterId, r.matterId), eq(matterParticipants.userId, a.userId)));
        visible = Boolean(m && canReadMatter(a, { classification: m.classification, createdBy: m.createdBy, participation: p ?? null }));
      }
    }
    if (visible) out.push({ ...r, actionable, actAs, overdue: r.status === "PENDING" && r.dueAt !== null && r.dueAt.getTime() < now, approvals: ds.filter((d) => d.decision === "APPROVE").length });
  }
  return out;
}

export async function getRequestDetail(tx: Tx, a: OrgActor, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw new NotFoundError();
  const all = await listRequests(tx, a);
  const r = all.find((x) => x.id === id);
  if (!r) throw new NotFoundError();
  const [full] = await tx.select().from(approvalRequests).where(eq(approvalRequests.id, id));
  const decisions = await tx.select({
      id: approvalDecisions.id, decision: approvalDecisions.decision, reason: approvalDecisions.reason, createdAt: approvalDecisions.createdAt,
      approverRole: approvalDecisions.approverRole, name: user.name,
      onBehalfOfName: sql<string | null>`(select u.name from "user" u where u.id = approval_decisions.on_behalf_of_user_id)`,
    })
    .from(approvalDecisions).innerJoin(user, eq(user.id, approvalDecisions.approverUserId))
    .where(eq(approvalDecisions.requestId, id)).orderBy(asc(approvalDecisions.createdAt));
  const namedIds = policyDefinitionSchema.parse(full.requirements).approvers.flatMap((x) => (x.kind === "user" ? [x.userId] : []));
  const named = namedIds.length ? await tx.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, namedIds)) : [];
  let matter: { id: string; reference: string; title: string } | null = null;
  if (full.matterId) {
    const [m] = await tx.select({ id: matters.id, reference: matters.reference, title: matters.title, classification: matters.classification, createdBy: matters.createdBy }).from(matters).where(eq(matters.id, full.matterId));
    const [p] = await tx.select({ role: matterParticipants.role, accessExpiresAt: matterParticipants.accessExpiresAt }).from(matterParticipants)
      .where(and(eq(matterParticipants.matterId, full.matterId), eq(matterParticipants.userId, a.userId)));
    if (m && canReadMatter(a, { classification: m.classification, createdBy: m.createdBy, participation: p ?? null })) matter = { id: m.id, reference: m.reference, title: m.title };
  }
  return { request: { ...r, summary: full.summary, facts: full.facts as Record<string, unknown>, definition: policyDefinitionSchema.parse(full.requirements) }, decisions, namedApprovers: named, matter };
}

export async function memberDirectory(tx: Tx, a: OrgActor) {
  return tx.select({ userId: memberships.userId, name: user.name, role: memberships.role }).from(memberships).innerJoin(user, eq(user.id, memberships.userId))
    .where(and(eq(memberships.orgId, a.orgId), eq(memberships.status, "ACTIVE"))).orderBy(asc(user.name));
}

/* ------------------------------------------------------------- delegation */

export const delegationSchema = z.object({
  delegateUserId: z.string().min(1, "Choose a person."),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a start date."),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose an end date."),
  reason: z.string().trim().max(500).optional().transform((v) => v || null),
});

const NON_DELEGATE_ROLES: Role[] = ["EXTERNAL_COUNSEL", "VIEWER"];

/**
 * Lets the actor hand their own approval authority to another member for a
 * bounded window (at most 90 days). Dates are whole days in the org's time
 * zone; the window ends at the end of the end date. Delegations cannot be
 * chained and do not grant anything except deciding as the delegator.
 */
export async function createDelegation(tx: Tx, a: OrgActor, input: z.infer<typeof delegationSchema>, timeZone: string) {
  if (!hasPermission(a.role, "approvals.read") || NON_DELEGATE_ROLES.includes(a.role)) throw new AuthorizationError();
  if (input.delegateUserId === a.userId) throw new UserError("You cannot delegate to yourself.");
  const [m] = await tx.select({ role: memberships.role }).from(memberships)
    .where(and(eq(memberships.orgId, a.orgId), eq(memberships.userId, input.delegateUserId), eq(memberships.status, "ACTIVE")));
  if (!m) throw new UserError("Choose an active member of this organisation.");
  if (NON_DELEGATE_ROLES.includes(m.role)) throw new UserError("Viewers and external counsel cannot receive approval authority.");
  const startsAt = zonedMidnight(input.startsOn, timeZone);
  const endsAt = new Date(zonedMidnight(input.endsOn, timeZone).getTime() + 86_400_000);
  if (endsAt <= startsAt) throw new UserError("The end date must be on or after the start date.");
  if (endsAt.getTime() - startsAt.getTime() > 90 * 86_400_000) throw new UserError("A delegation can last at most 90 days.");
  if (endsAt.getTime() < Date.now()) throw new UserError("The end date is in the past.");
  const [d] = await tx.insert(approvalDelegations).values({ orgId: a.orgId, delegatorUserId: a.userId, delegateUserId: input.delegateUserId, startsAt, endsAt, reason: input.reason })
    .returning({ id: approvalDelegations.id });
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "approval.delegate", resourceType: "approval_delegation", resourceId: d.id, metadata: { delegateUserId: input.delegateUserId } });
  return d;
}

export async function revokeDelegation(tx: Tx, a: OrgActor, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw new NotFoundError();
  const res = await tx.update(approvalDelegations).set({ revokedAt: new Date() })
    .where(and(eq(approvalDelegations.id, id), eq(approvalDelegations.orgId, a.orgId), isNull(approvalDelegations.revokedAt),
      sql`(${approvalDelegations.delegatorUserId} = ${a.userId} or ${approvalDelegations.delegateUserId} = ${a.userId})`))
    .returning({ id: approvalDelegations.id });
  if (!res.length) throw new NotFoundError();
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "approval.delegate_revoke", resourceType: "approval_delegation", resourceId: id });
}

export async function listDelegations(tx: Tx, a: OrgActor) {
  const rows = await tx.select({
      id: approvalDelegations.id, delegatorUserId: approvalDelegations.delegatorUserId, delegateUserId: approvalDelegations.delegateUserId,
      startsAt: approvalDelegations.startsAt, endsAt: approvalDelegations.endsAt, reason: approvalDelegations.reason, revokedAt: approvalDelegations.revokedAt,
      delegatorName: sql<string>`(select u.name from "user" u where u.id = approval_delegations.delegator_user_id)`,
      delegateName: sql<string>`(select u.name from "user" u where u.id = approval_delegations.delegate_user_id)`,
    })
    .from(approvalDelegations)
    .where(and(eq(approvalDelegations.orgId, a.orgId), sql`(${approvalDelegations.delegatorUserId} = ${a.userId} or ${approvalDelegations.delegateUserId} = ${a.userId})`,
      isNull(approvalDelegations.revokedAt), gt(approvalDelegations.endsAt, new Date())))
    .orderBy(asc(approvalDelegations.startsAt));
  return {
    given: rows.filter((r) => r.delegatorUserId === a.userId),
    received: rows.filter((r) => r.delegateUserId === a.userId),
  };
}

/** UTC instant of 00:00 on a calendar date in the given IANA time zone. */
export function zonedMidnight(date: string, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(guess)).reduce<Record<string, number>>((acc, p) => (p.type === "literal" ? acc : { ...acc, [p.type]: Number(p.value) }), {});
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return new Date(guess - (asUtc - guess));
}
