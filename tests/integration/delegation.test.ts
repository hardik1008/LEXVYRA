import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { approvalDelegations, approvalPolicyVersions, approvalRequests } from "@/server/db/schema";
import {
  activatePolicyVersion, createDelegation, createPolicy, createPolicySchema, createRequest, decide, delegationSchema, getRequestDetail,
  listRequests, requestSchema, revokeDelegation,
} from "@/server/domain/approvals";
import type { OrgActor } from "@/server/domain/matters";
import { addMember, as, makeOrg, makeUser } from "./helpers";

let owner: OrgActor, admin: OrgActor, l1: OrgActor, l2: OrgActor, l3: OrgActor, member: OrgActor, viewer: OrgActor;
let policyId: string;
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
  const ids = await Promise.all(["dg-owner", "dg-admin", "dg-l1", "dg-l2", "dg-l3", "dg-member", "dg-viewer"].map(makeUser));
  const org = await makeOrg(ids[0], "Delegation Org");
  owner = { userId: ids[0], orgId: org, role: "OWNER" };
  admin = await addMember(org, ids[1], "LEGAL_ADMIN");
  l1 = await addMember(org, ids[2], "LAWYER");
  l2 = await addMember(org, ids[3], "LAWYER");
  l3 = await addMember(org, ids[4], "LAWYER");
  member = await addMember(org, ids[5], "MEMBER");
  viewer = await addMember(org, ids[6], "VIEWER");
  // Two lawyers must approve; 48h deadline, escalate to legal admins.
  const definition = JSON.stringify({ schemaVersion: 1, conditions: [], approvers: [{ kind: "role", role: "LAWYER", count: 2 }], slaHours: 48, escalateToRole: "LEGAL_ADMIN" });
  const p = await as(admin, (tx) => createPolicy(tx, admin, createPolicySchema.parse({ name: "Two lawyers", trigger: "SETTLEMENT", definition })));
  policyId = p.id;
  const [{ id }] = await as(admin, (tx) => tx.select({ id: approvalPolicyVersions.id }).from(approvalPolicyVersions).where(eq(approvalPolicyVersions.policyId, p.id)));
  await as(admin, (tx) => activatePolicyVersion(tx, admin, id));
});

const newRequest = (title: string) => as(member, (tx) => createRequest(tx, member, requestSchema.parse({ policyId, title, facts: "{}" })));

describe("approval deadlines", () => {
  it("freezes a due date from the policy SLA and rejects escalation without one", async () => {
    const { id } = await newRequest("Settle claim A");
    const [r] = await as(member, (tx) => tx.select().from(approvalRequests).where(eq(approvalRequests.id, id)));
    expect(r.dueAt!.getTime() - r.createdAt.getTime()).toBeGreaterThan(47.9 * 3600_000);
    const bad = JSON.stringify({ schemaVersion: 1, conditions: [], approvers: [{ kind: "role", role: "LAWYER", count: 1 }], escalateToRole: "LEGAL_ADMIN" });
    expect(() => createPolicySchema.parse({ name: "Bad", trigger: "GENERAL", definition: bad })).toThrow();
  });
});

describe("approval delegation", () => {
  it("lets a delegate decide on the delegator's behalf, recorded as such", async () => {
    await as(l1, (tx) => createDelegation(tx, l1, delegationSchema.parse({ delegateUserId: admin.userId, startsOn: day(-1), endsOn: day(5), reason: "Leave" }), "UTC"));
    const { id } = await newRequest("Settle claim B");
    const row = (await as(admin, (tx) => listRequests(tx, admin))).find((r) => r.id === id)!;
    expect(row.actAs.map((x) => x.userId)).toEqual([l1.userId]); // legal admin is not an approver in their own right
    await as(admin, (tx) => decide(tx, admin, { requestId: id, decision: "APPROVE", reason: "For L1 while away", onBehalfOf: l1.userId }));
    const detail = await as(member, (tx) => getRequestDetail(tx, member, id));
    expect(detail.decisions[0]).toMatchObject({ approverRole: "LAWYER" });
    expect(detail.decisions[0].onBehalfOfName).toBeTruthy();
    // The delegator cannot also decide: their authority is used up.
    await expect(as(l1, (tx) => decide(tx, l1, { requestId: id, decision: "APPROVE", reason: "again" }))).rejects.toThrow(/already been recorded/);
    expect(await as(l2, (tx) => decide(tx, l2, { requestId: id, decision: "APPROVE", reason: "Agreed" }))).toBe("APPROVED");
  });

  it("never lets one person fill two approver places", async () => {
    await as(l3, (tx) => createDelegation(tx, l3, delegationSchema.parse({ delegateUserId: l2.userId, startsOn: day(0), endsOn: day(3) }), "UTC"));
    const { id } = await newRequest("Settle claim C");
    await as(l2, (tx) => decide(tx, l2, { requestId: id, decision: "APPROVE", reason: "Mine" }));
    await expect(as(l2, (tx) => decide(tx, l2, { requestId: id, decision: "APPROVE", reason: "And for L3", onBehalfOf: l3.userId }))).rejects.toThrow(/already recorded a decision/);
  });

  it("refuses unauthorised, expired, revoked and invalid delegations", async () => {
    const { id } = await newRequest("Settle claim D");
    await expect(as(owner, (tx) => decide(tx, owner, { requestId: id, decision: "APPROVE", reason: "pretend", onBehalfOf: l2.userId }))).rejects.toThrow(/active delegation/);
    await expect(as(l2, (tx) => createDelegation(tx, l2, delegationSchema.parse({ delegateUserId: viewer.userId, startsOn: day(0), endsOn: day(1) }), "UTC"))).rejects.toThrow(/Viewers/);
    await expect(as(l2, (tx) => createDelegation(tx, l2, delegationSchema.parse({ delegateUserId: member.userId, startsOn: day(0), endsOn: day(120) }), "UTC"))).rejects.toThrow(/90 days/);
    await expect(as(l2, (tx) => createDelegation(tx, l2, delegationSchema.parse({ delegateUserId: l2.userId, startsOn: day(0), endsOn: day(1) }), "UTC"))).rejects.toThrow(/yourself/);
    const future = await as(l2, (tx) => createDelegation(tx, l2, delegationSchema.parse({ delegateUserId: owner.userId, startsOn: day(10), endsOn: day(12) }), "UTC"));
    await expect(as(owner, (tx) => decide(tx, owner, { requestId: id, decision: "APPROVE", reason: "too early", onBehalfOf: l2.userId }))).rejects.toThrow(/active delegation/);
    await as(l2, (tx) => revokeDelegation(tx, l2, future.id));
    await expect(as(l2, (tx) => tx.update(approvalDelegations).set({ endsAt: new Date(Date.now() + 1e9) }).where(eq(approvalDelegations.id, future.id)))).rejects.toThrow();
  });

  it("does not let a delegate approve on behalf of the requester", async () => {
    await as(l1, (tx) => createDelegation(tx, l1, delegationSchema.parse({ delegateUserId: l3.userId, startsOn: day(0), endsOn: day(2) }), "UTC"));
    const { id } = await as(l1, (tx) => createRequest(tx, l1, requestSchema.parse({ policyId, title: "L1's own request", facts: "{}" })));
    await expect(as(l3, (tx) => decide(tx, l3, { requestId: id, decision: "APPROVE", reason: "for requester", onBehalfOf: l1.userId }))).rejects.toThrow(/on behalf of the requester/);
  });
});
