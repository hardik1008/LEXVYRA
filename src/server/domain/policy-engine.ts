/**
 * Declarative approval-policy engine. PURE and typed:
 *  - Definitions are validated by strict zod schemas; unknown keys, facts or
 *    operators are rejected (fail closed).
 *  - Evaluation never executes code from the database.
 *  - Missing or type-mismatched facts fail closed.
 */
import { z } from "zod";
import { ROLES, CLASSIFICATIONS, type Role } from "@/server/permissions/policy";

export const FACTS = {
  contract_value: { label: "Contract value", type: "number" },
  term_months: { label: "Term (months)", type: "number" },
  classification: { label: "Confidentiality", type: "classification" },
  jurisdiction_code: { label: "Jurisdiction", type: "string" },
  involves_personal_data: { label: "Involves personal data", type: "boolean" },
  counterparty_is_new: { label: "New counterparty", type: "boolean" },
} as const;
export type FactKey = keyof typeof FACTS;
const FACT_KEYS = Object.keys(FACTS) as [FactKey, ...FactKey[]];

const numberCond = z.object({
  fact: z.enum(["contract_value", "term_months"]),
  op: z.enum(["gt", "gte", "lt", "lte", "eq"]),
  value: z.number().finite(),
}).strict();
const boolCond = z.object({
  fact: z.enum(["involves_personal_data", "counterparty_is_new"]),
  op: z.literal("eq"),
  value: z.boolean(),
}).strict();
const classCond = z.object({
  fact: z.literal("classification"),
  op: z.enum(["eq", "in"]),
  value: z.union([z.enum(CLASSIFICATIONS), z.array(z.enum(CLASSIFICATIONS)).min(1).max(4)]),
}).strict();
const stringCond = z.object({
  fact: z.literal("jurisdiction_code"),
  op: z.enum(["eq", "neq", "in"]),
  value: z.union([z.string().regex(/^[A-Z]{2}(-[A-Z0-9]{1,3})?$/), z.array(z.string().regex(/^[A-Z]{2}(-[A-Z0-9]{1,3})?$/)).min(1).max(50)]),
}).strict();

export const conditionSchema = z.union([numberCond, boolCond, classCond, stringCond]);
export type Condition = z.infer<typeof conditionSchema>;

export const approverRuleSchema = z.union([
  z.object({ kind: z.literal("role"), role: z.enum(ROLES).exclude(["EXTERNAL_COUNSEL", "VIEWER"]), count: z.number().int().min(1).max(5) }).strict(),
  z.object({ kind: z.literal("user"), userId: z.string().min(1) }).strict(),
]);
export type ApproverRule = z.infer<typeof approverRuleSchema>;

export const policyDefinitionSchema = z.object({
  schemaVersion: z.literal(1),
  conditions: z.array(conditionSchema).max(10),
  approvers: z.array(approverRuleSchema).min(1, "A policy needs at least one approver rule.").max(5),
  /** Optional decision deadline in hours from submission. */
  slaHours: z.number().int().min(1).max(720).optional(),
  /** Optional role notified (in addition to pending approvers) once the deadline passes. Notification only: it grants no authority. */
  escalateToRole: z.enum(ROLES).exclude(["EXTERNAL_COUNSEL", "VIEWER"]).optional(),
}).strict().refine((d) => !d.escalateToRole || d.slaHours, { message: "Escalation needs a decision deadline.", path: ["escalateToRole"] });
export type PolicyDefinition = z.infer<typeof policyDefinitionSchema>;

export const factsSchema = z.object({
  contract_value: z.number().finite().nonnegative().optional(),
  term_months: z.number().int().nonnegative().max(1200).optional(),
  classification: z.enum(CLASSIFICATIONS).optional(),
  jurisdiction_code: z.string().regex(/^[A-Z]{2}(-[A-Z0-9]{1,3})?$/).optional(),
  involves_personal_data: z.boolean().optional(),
  counterparty_is_new: z.boolean().optional(),
}).strict();
export type Facts = z.infer<typeof factsSchema>;

export type Evaluation =
  | { status: "APPLIES"; matched: number }
  | { status: "NOT_APPLICABLE"; failedCondition: number }
  | { status: "ERROR"; reason: string };

/** Evaluate all conditions (logical AND). Any uncertainty fails closed as ERROR. */
export function evaluatePolicy(defInput: unknown, factsInput: unknown): Evaluation {
  const def = policyDefinitionSchema.safeParse(defInput);
  if (!def.success) return { status: "ERROR", reason: "Policy definition is invalid or uses unsupported conditions." };
  const facts = factsSchema.safeParse(factsInput);
  if (!facts.success) return { status: "ERROR", reason: "Submitted facts are invalid." };
  const f = facts.data;
  for (let i = 0; i < def.data.conditions.length; i++) {
    const c = def.data.conditions[i];
    const actual = f[c.fact as FactKey];
    if (actual === undefined) return { status: "ERROR", reason: `This policy requires "${FACTS[c.fact as FactKey].label}".` };
    let ok: boolean;
    switch (c.fact) {
      case "contract_value":
      case "term_months": {
        const a = actual as number, v = c.value as number;
        ok = c.op === "gt" ? a > v : c.op === "gte" ? a >= v : c.op === "lt" ? a < v : c.op === "lte" ? a <= v : a === v;
        break;
      }
      case "involves_personal_data":
      case "counterparty_is_new":
        ok = actual === c.value;
        break;
      case "classification":
      case "jurisdiction_code": {
        const list = Array.isArray(c.value) ? c.value : [c.value];
        if (c.op === "in") ok = (list as string[]).includes(actual as string);
        else if (c.op === "eq") ok = !Array.isArray(c.value) && actual === c.value;
        else if (c.op === "neq") ok = !Array.isArray(c.value) && actual !== c.value;
        else return { status: "ERROR", reason: "Unsupported operator." };
        break;
      }
      default:
        return { status: "ERROR", reason: "Unsupported condition." };
    }
    if (!ok) return { status: "NOT_APPLICABLE", failedCondition: i };
  }
  return { status: "APPLIES", matched: def.data.conditions.length };
}

export interface Member { userId: string; role: Role }
export interface Decision { approverUserId: string; decision: "APPROVE" | "REJECT"; satisfiesRule: number | null }

/** Check every approver rule can be satisfied by someone other than the requester. */
/** Approvers whose decision is still needed, given decisions so far (pure; used for escalation notices). */
export function pendingApprovers(def: PolicyDefinition, members: Member[], requesterId: string, decisions: Decision[], decidedUserIds: Set<string>): Member[] {
  if (outcome(def, decisions) !== "PENDING") return [];
  return members.filter((m) => m.userId !== requesterId && !decidedUserIds.has(m.userId) && ruleForApprover(def, m, decisions) !== null);
}

export function resolveApprovers(def: PolicyDefinition, members: Member[], requesterId: string): { ok: true } | { ok: false; reason: string } {
  for (const r of def.approvers) {
    const eligible = members.filter((m) => m.userId !== requesterId && (r.kind === "role" ? m.role === r.role : m.userId === r.userId));
    const needed = r.kind === "role" ? r.count : 1;
    if (eligible.length < needed) {
      return { ok: false, reason: r.kind === "role"
        ? `Not enough eligible approvers with role ${r.role.replaceAll("_", " ").toLowerCase()} (requesters cannot approve their own requests).`
        : "A named approver is not an active member or is the requester." };
    }
  }
  return { ok: true };
}

/** Which unmet rule (if any) this member's approval would satisfy. */
export function ruleForApprover(def: PolicyDefinition, member: Member, decisions: Decision[]): number | null {
  for (let i = 0; i < def.approvers.length; i++) {
    const r = def.approvers[i];
    const fits = r.kind === "role" ? member.role === r.role : member.userId === r.userId;
    if (!fits) continue;
    const have = decisions.filter((d) => d.decision === "APPROVE" && d.satisfiesRule === i).length;
    if (have < (r.kind === "role" ? r.count : 1)) return i;
  }
  return null;
}

export function outcome(def: PolicyDefinition, decisions: Decision[]): "PENDING" | "APPROVED" | "REJECTED" {
  if (decisions.some((d) => d.decision === "REJECT")) return "REJECTED";
  const all = def.approvers.every((r, i) => decisions.filter((d) => d.decision === "APPROVE" && d.satisfiesRule === i).length >= (r.kind === "role" ? r.count : 1));
  return all ? "APPROVED" : "PENDING";
}

export function describeCondition(c: Condition, currency = ""): string {
  const label = FACTS[c.fact as FactKey].label;
  const ops: Record<string, string> = { gt: ">", gte: "≥", lt: "<", lte: "≤", eq: "is", neq: "is not", in: "is one of" };
  const v = Array.isArray(c.value) ? c.value.join(", ") : typeof c.value === "boolean" ? (c.value ? "yes" : "no") : c.fact === "contract_value" ? `${currency} ${Number(c.value).toLocaleString("en")}`.trim() : String(c.value);
  return `${label} ${ops[c.op]} ${v}`;
}
export { FACT_KEYS };
