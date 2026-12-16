import { describe, expect, it } from "vitest";
import { evaluatePolicy, outcome, resolveApprovers, ruleForApprover, type Decision, type PolicyDefinition } from "@/server/domain/policy-engine";

const def: PolicyDefinition = {
  schemaVersion: 1,
  conditions: [{ fact: "contract_value", op: "gt", value: 10_000 }, { fact: "classification", op: "eq", value: "CONFIDENTIAL" }],
  approvers: [{ kind: "role", role: "LAWYER", count: 2 }, { kind: "user", userId: "cfo" }],
};

describe("evaluatePolicy", () => {
  it("applies when every condition holds", () => {
    expect(evaluatePolicy(def, { contract_value: 50_000, classification: "CONFIDENTIAL" })).toEqual({ status: "APPLIES", matched: 2 });
  });
  it("reports the first failed condition", () => {
    expect(evaluatePolicy(def, { contract_value: 500, classification: "CONFIDENTIAL" })).toEqual({ status: "NOT_APPLICABLE", failedCondition: 0 });
  });
  it("fails closed when a required fact is missing", () => {
    expect(evaluatePolicy(def, { contract_value: 50_000 }).status).toBe("ERROR");
  });
  it("rejects unknown facts, operators and keys (no code in policies)", () => {
    expect(evaluatePolicy({ ...def, conditions: [{ fact: "contract_value", op: "regex", value: 1 }] }, {}).status).toBe("ERROR");
    expect(evaluatePolicy({ ...def, conditions: [{ fact: "eval", op: "eq", value: "x" }] }, {}).status).toBe("ERROR");
    expect(evaluatePolicy({ ...def, script: "process.exit()" }, {}).status).toBe("ERROR");
    expect(evaluatePolicy(def, { contract_value: 50_000, classification: "CONFIDENTIAL", injected: true }).status).toBe("ERROR");
  });
  it("rejects type-mismatched facts", () => {
    expect(evaluatePolicy(def, { contract_value: "50000", classification: "CONFIDENTIAL" }).status).toBe("ERROR");
  });
  it("supports jurisdiction exclusion", () => {
    const d: PolicyDefinition = { schemaVersion: 1, conditions: [{ fact: "jurisdiction_code", op: "neq", value: "GB" }], approvers: [{ kind: "role", role: "LAWYER", count: 1 }] };
    expect(evaluatePolicy(d, { jurisdiction_code: "US" }).status).toBe("APPLIES");
    expect(evaluatePolicy(d, { jurisdiction_code: "GB" }).status).toBe("NOT_APPLICABLE");
  });
});

describe("routing and outcome", () => {
  const members = [
    { userId: "l1", role: "LAWYER" as const }, { userId: "l2", role: "LAWYER" as const },
    { userId: "cfo", role: "MEMBER" as const }, { userId: "req", role: "LAWYER" as const },
  ];
  it("never counts the requester as an eligible approver", () => {
    expect(resolveApprovers(def, members, "req").ok).toBe(true);
    expect(resolveApprovers(def, members.filter((m) => m.userId !== "l2"), "req").ok).toBe(false);
    expect(resolveApprovers(def, members, "cfo").ok).toBe(false);
  });
  it("is approved only once every rule is satisfied, and rejected by any rejection", () => {
    const d: Decision[] = [];
    const add = (userId: string, role: "LAWYER" | "MEMBER", decision: "APPROVE" | "REJECT") =>
      d.push({ approverUserId: userId, decision, satisfiesRule: ruleForApprover(def, { userId, role }, d) });
    add("l1", "LAWYER", "APPROVE");
    expect(outcome(def, d)).toBe("PENDING");
    add("cfo", "MEMBER", "APPROVE");
    expect(outcome(def, d)).toBe("PENDING");
    add("l2", "LAWYER", "APPROVE");
    expect(outcome(def, d)).toBe("APPROVED");
    expect(outcome(def, [...d, { approverUserId: "x", decision: "REJECT", satisfiesRule: 0 }])).toBe("REJECTED");
  });
  it("gives no rule to an approver whose rules are already satisfied", () => {
    const d: Decision[] = [{ approverUserId: "cfo", decision: "APPROVE", satisfiesRule: 1 }];
    expect(ruleForApprover(def, { userId: "cfo", role: "MEMBER" }, d)).toBeNull();
    expect(ruleForApprover(def, { userId: "m", role: "MEMBER" }, [])).toBeNull();
  });
});

describe("deadlines and escalation targets", () => {
  it("accepts an SLA with an escalation role and rejects escalation without an SLA", async () => {
    const { policyDefinitionSchema } = await import("@/server/domain/policy-engine");
    const base = { schemaVersion: 1, conditions: [], approvers: [{ kind: "role", role: "LAWYER", count: 1 }] };
    expect(policyDefinitionSchema.safeParse({ ...base, slaHours: 24, escalateToRole: "LEGAL_ADMIN" }).success).toBe(true);
    expect(policyDefinitionSchema.safeParse({ ...base, escalateToRole: "LEGAL_ADMIN" }).success).toBe(false);
    expect(policyDefinitionSchema.safeParse({ ...base, slaHours: 24, escalateToRole: "EXTERNAL_COUNSEL" }).success).toBe(false);
    expect(policyDefinitionSchema.safeParse({ ...base, slaHours: 0 }).success).toBe(false);
  });

  it("lists only approvers still needed", async () => {
    const { pendingApprovers, policyDefinitionSchema } = await import("@/server/domain/policy-engine");
    const def = policyDefinitionSchema.parse({ schemaVersion: 1, conditions: [], approvers: [{ kind: "role", role: "LAWYER", count: 2 }, { kind: "role", role: "LEGAL_ADMIN", count: 1 }] });
    const members = [{ userId: "req", role: "LAWYER" as const }, { userId: "l1", role: "LAWYER" as const }, { userId: "l2", role: "LAWYER" as const }, { userId: "la", role: "LEGAL_ADMIN" as const }];
    const decisions = [{ approverUserId: "la", decision: "APPROVE" as const, satisfiesRule: 1 }];
    expect(pendingApprovers(def, members, "req", decisions, new Set(["la"])).map((m) => m.userId)).toEqual(["l1", "l2"]);
    const rejected = [{ approverUserId: "l1", decision: "REJECT" as const, satisfiesRule: 0 }];
    expect(pendingApprovers(def, members, "req", rejected, new Set(["l1"]))).toEqual([]);
  });
});
