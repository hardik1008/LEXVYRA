import { beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { withScope } from "@/server/db/scope";
import { approvalPolicyVersions, auditEvents, matters } from "@/server/db/schema";
import { createMatter, createMatterSchema, getMatter, listMatters, type OrgActor } from "@/server/domain/matters";
import { activatePolicyVersion, createPolicy, createPolicySchema, createRequest, decide, requestSchema } from "@/server/domain/approvals";
import { createMemory, memorySchema } from "@/server/domain/memory";
import { askVyra, getExecution, retrieveContext } from "@/server/domain/vyra";
import type { AIProvider } from "@/server/ai/types";
import { addMember, as, makeOrg, makeUser } from "./helpers";

let ownerA: OrgActor, lawyerA: OrgActor, lawyer2A: OrgActor, ownerB: OrgActor;

beforeAll(async () => {
  const oa = await makeUser("owner-a"), la = await makeUser("lawyer-a"), l2 = await makeUser("lawyer2-a"), ob = await makeUser("owner-b");
  const orgA = await makeOrg(oa, "Alpha"), orgB = await makeOrg(ob, "Beta");
  ownerA = { userId: oa, orgId: orgA, role: "OWNER" };
  ownerB = { userId: ob, orgId: orgB, role: "OWNER" };
  lawyerA = await addMember(orgA, la, "LAWYER");
  lawyer2A = await addMember(orgA, l2, "LAWYER");
});

const newMatter = (a: OrgActor, classification: string, title = "Test matter") =>
  as(a, (tx) => createMatter(tx, a, createMatterSchema.parse({ title, matterType: "Commercial contract", classification })));

describe("tenant isolation (database row-level security)", () => {
  it("returns no rows from another organisation even without an org filter", async () => {
    const { id } = await newMatter(ownerA, "INTERNAL", "Alpha internal");
    const seen = await as(ownerB, (tx) => tx.select({ id: matters.id }).from(matters));
    expect(seen.map((r) => r.id)).not.toContain(id);
  });
  it("rejects writes into another organisation", async () => {
    await expect(as(ownerB, (tx) => tx.insert(matters).values({
      orgId: ownerA.orgId, reference: "M-X", title: "forged", matterType: "Commercial contract", createdBy: ownerB.userId,
    }))).rejects.toThrow();
  });
  it("sees nothing at all without a scope", async () => {
    const rows = await db.transaction((tx) => tx.select({ n: sql<number>`count(*)::int` }).from(matters));
    expect(rows[0].n).toBe(0);
  });
});

describe("restricted content", () => {
  it("is hidden from the organisation OWNER unless they participate", async () => {
    const { id } = await newMatter(lawyerA, "RESTRICTED", "Sensitive investigation");
    const list = await as(ownerA, (tx) => listMatters(tx, ownerA));
    expect(list.map((m) => m.id)).not.toContain(id);
    await expect(as(ownerA, (tx) => getMatter(tx, ownerA, id))).rejects.toThrow("Not found");
    const own = await as(lawyerA, (tx) => listMatters(tx, lawyerA));
    expect(own.map((m) => m.id)).toContain(id);
  });
  it("is excluded from VYRA retrieval for users who cannot read it", async () => {
    await as(lawyerA, (tx) => createMemory(tx, lawyerA, memorySchema.parse({ kind: "FACT", subject: "Settlement reserve", statement: "Reserve is 2.4m for the Kestrel dispute.", classification: "RESTRICTED" })));
    const ownerCtx = await as(ownerA, (tx) => retrieveContext(tx, ownerA, "What is the settlement reserve?"));
    expect(ownerCtx.map((c) => c.statement).join(" ")).not.toContain("2.4m");
    const lawyerCtx = await as(lawyerA, (tx) => retrieveContext(tx, lawyerA, "What is the settlement reserve?"));
    expect(lawyerCtx.map((c) => c.statement).join(" ")).toContain("2.4m");
  });
});

describe("audit log", () => {
  it("is append-only, even for the application role", async () => {
    await expect(as(ownerA, (tx) => tx.update(auditEvents).set({ action: "tampered" }).where(eq(auditEvents.orgId, ownerA.orgId)))).rejects.toThrow();
    await expect(as(ownerA, (tx) => tx.delete(auditEvents).where(eq(auditEvents.orgId, ownerA.orgId)))).rejects.toThrow();
  });
});

describe("approvals", () => {
  let requestId: string;
  let versionId: string;
  beforeAll(async () => {
    const definition = JSON.stringify({ schemaVersion: 1, conditions: [{ fact: "contract_value", op: "gte", value: 1000 }], approvers: [{ kind: "role", role: "LAWYER", count: 1 }] });
    const p = await as(ownerA, (tx) => createPolicy(tx, ownerA, createPolicySchema.parse({ name: "Contracts", trigger: "CONTRACT_EXECUTION", definition })));
    [{ id: versionId }] = await as(ownerA, (tx) => tx.select({ id: approvalPolicyVersions.id }).from(approvalPolicyVersions).where(eq(approvalPolicyVersions.policyId, p.id)));
    await as(ownerA, (tx) => activatePolicyVersion(tx, ownerA, versionId));
    ({ id: requestId } = await as(lawyerA, (tx) => createRequest(tx, lawyerA, requestSchema.parse({ policyId: p.id, title: "Sign supplier MSA", facts: JSON.stringify({ contract_value: 5000 }) }))));
  });
  it("keeps activated policy versions immutable", async () => {
    await expect(as(ownerA, (tx) => tx.update(approvalPolicyVersions).set({ definition: { schemaVersion: 1, conditions: [], approvers: [] } }).where(eq(approvalPolicyVersions.id, versionId)))).rejects.toThrow();
  });
  it("forbids deciding your own request", async () => {
    await expect(as(lawyerA, (tx) => decide(tx, lawyerA, { requestId, decision: "APPROVE", reason: "self approval" }))).rejects.toThrow("own request");
  });
  it("forbids decisions from people who are not required approvers", async () => {
    await expect(as(ownerA, (tx) => decide(tx, ownerA, { requestId, decision: "APPROVE", reason: "owner override" }))).rejects.toThrow("not a required approver");
  });
  it("resolves when a required approver decides", async () => {
    expect(await as(lawyer2A, (tx) => decide(tx, lawyer2A, { requestId, decision: "APPROVE", reason: "Within playbook." }))).toBe("APPROVED");
  });
});

describe("VYRA orchestration", () => {
  beforeAll(async () => {
    await as(ownerA, (tx) => createMemory(tx, ownerA, memorySchema.parse({ kind: "FACT", subject: "Fiscal year end", statement: "Alpha's fiscal year ends on 31 March.", classification: "INTERNAL" })));
  });
  it("records a BLOCKED execution and calls no model when no provider is configured", async () => {
    const { executionId } = await askVyra(ownerA, "When does the fiscal year end?", null);
    const { execution, records } = await as(ownerA, (tx) => getExecution(tx, ownerA, executionId));
    expect(execution.status).toBe("BLOCKED");
    expect(execution.answer).toBeNull();
    expect(records.length).toBeGreaterThan(0);
  });
  it("validates citations from a provider and holds the answer for review (test adapter, no network)", async () => {
    let prompt = "";
    const fake: AIProvider = { id: "test", model: "test-model", generate: async (r) => { prompt = r.prompt; return { text: "It ends on 31 March [K1]. See also [K7].", inputTokens: 10, outputTokens: 5, servedModel: "test-model" }; } };
    const { executionId } = await askVyra(ownerA, "When does the fiscal year end?", fake);
    const { execution } = await as(ownerA, (tx) => getExecution(tx, ownerA, executionId));
    expect(prompt).toContain("31 March");
    expect(prompt).not.toContain("2.4m");
    expect(execution.status).toBe("AWAITING_REVIEW");
    expect(execution.validation).toBe("UNKNOWN_CITATIONS");
  });
  it("keeps one user's VYRA history private from others in the same organisation", async () => {
    const { executionId } = await askVyra(ownerA, "When does the fiscal year end?", null);
    await expect(as(lawyerA, (tx) => getExecution(tx, lawyerA, executionId))).rejects.toThrow("Not found");
  });
});

describe("scope helper", () => {
  it("does not leak scope between pooled transactions", async () => {
    await withScope({ userId: ownerA.userId, orgId: ownerA.orgId }, async () => undefined);
    const r = await db.transaction((tx) => tx.execute(sql`select current_setting('app.org_id', true) as org`));
    expect([null, ""]).toContain((r.rows[0] as { org: string | null }).org);
  });
});
