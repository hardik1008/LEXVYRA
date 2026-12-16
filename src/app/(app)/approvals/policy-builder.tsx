"use client";

import { useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { ActionButton, ActionForm, F, Submit } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { activatePolicyAction, createPolicyAction, saveDraftAction } from "./actions";

type Cond = { fact: string; op: string; value: string };
type Rule = { kind: "role"; role: string; count: number } | { kind: "user"; userId: string };

const FACTS: Record<string, { label: string; type: "number" | "boolean" | "classification" | "jurisdiction" }> = {
  contract_value: { label: "Contract value", type: "number" },
  term_months: { label: "Term (months)", type: "number" },
  classification: { label: "Confidentiality", type: "classification" },
  jurisdiction_code: { label: "Jurisdiction", type: "jurisdiction" },
  involves_personal_data: { label: "Involves personal data", type: "boolean" },
  counterparty_is_new: { label: "New counterparty", type: "boolean" },
};
const OPS = { number: [["gt", ">"], ["gte", "≥"], ["lt", "<"], ["lte", "≤"], ["eq", "="]], boolean: [["eq", "is"]], classification: [["eq", "is"]], jurisdiction: [["eq", "is"], ["neq", "is not"]] } as const;
const ROLES = ["OWNER", "ADMIN", "LEGAL_ADMIN", "LAWYER", "LEGAL_OPERATIONS", "MEMBER"];
const pretty = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replaceAll("_", " ");

type Sla = { hours: string; escalateTo: string };

function toDefinition(conds: Cond[], rules: Rule[], sla: Sla) {
  const hours = Number(sla.hours);
  return {
    schemaVersion: 1,
    conditions: conds.map((c) => {
      const t = FACTS[c.fact].type;
      const value = t === "number" ? Number(c.value) : t === "boolean" ? c.value === "true" : c.value;
      return { fact: c.fact, op: c.op, value };
    }),
    approvers: rules,
    ...(sla.hours && Number.isFinite(hours) ? { slaHours: hours } : {}),
    ...(sla.hours && sla.escalateTo ? { escalateToRole: sla.escalateTo } : {}),
  };
}

export function PolicyBuilder({
  triggers, members, jurisdictions, currency, existing,
}: {
  triggers: readonly string[];
  members: { userId: string; name: string; role: string }[];
  jurisdictions: { code: string; name: string }[];
  currency: string;
  existing?: { policyId: string; definition: { conditions: { fact: string; op: string; value: unknown }[]; approvers: Rule[]; slaHours?: number; escalateToRole?: string } };
}) {
  const [conds, setConds] = useState<Cond[]>(existing ? existing.definition.conditions.map((c) => ({ fact: c.fact, op: c.op, value: String(c.value) })) : []);
  const [rules, setRules] = useState<Rule[]>(existing ? existing.definition.approvers : [{ kind: "role", role: "LEGAL_ADMIN", count: 1 }]);
  const [sla, setSla] = useState<Sla>({ hours: existing?.definition.slaHours ? String(existing.definition.slaHours) : "", escalateTo: existing?.definition.escalateToRole ?? "" });
  const def = useMemo(() => JSON.stringify(toDefinition(conds, rules, sla)), [conds, rules, sla]);

  const valueInput = (c: Cond, i: number) => {
    const t = FACTS[c.fact].type;
    const set = (value: string) => setConds(conds.map((x, j) => (j === i ? { ...x, value } : x)));
    if (t === "number") return <Input type="number" min="0" step="any" value={c.value} onChange={(e) => set(e.target.value)} aria-label="Value" />;
    if (t === "boolean") return <Select value={c.value} onChange={(e) => set(e.target.value)} aria-label="Value"><option value="true">Yes</option><option value="false">No</option></Select>;
    if (t === "classification") return <Select value={c.value} onChange={(e) => set(e.target.value)} aria-label="Value">{["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"].map((v) => <option key={v} value={v}>{pretty(v)}</option>)}</Select>;
    return <Select value={c.value} onChange={(e) => set(e.target.value)} aria-label="Value">{jurisdictions.map((j) => <option key={j.code} value={j.code}>{j.name}</option>)}</Select>;
  };

  const body = (
    <>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-[13px] font-medium text-ink-2 mb-1">Applies when <span className="font-normal text-muted">(all conditions; none = always)</span></legend>
        {conds.map((c, i) => (
          <div key={i} className="grid grid-cols-1 sm:grid-cols-[minmax(0,14rem)_6.5rem_minmax(0,14rem)_auto] items-center gap-2">
            <Select value={c.fact} aria-label="Fact" onChange={(e) => {
              const fact = e.target.value; const t = FACTS[fact].type;
              setConds(conds.map((x, j) => (j === i ? { fact, op: OPS[t][0][0], value: t === "boolean" ? "true" : t === "classification" ? "RESTRICTED" : t === "jurisdiction" ? jurisdictions[0]?.code ?? "" : "" } : x)));
            }}>
              {Object.entries(FACTS).map(([k, f]) => <option key={k} value={k}>{f.label}{k === "contract_value" ? ` (${currency})` : ""}</option>)}
            </Select>
            <Select value={c.op} aria-label="Operator" onChange={(e) => setConds(conds.map((x, j) => (j === i ? { ...x, op: e.target.value } : x)))}>
              {OPS[FACTS[c.fact].type].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
            {valueInput(c, i)}
            <Button variant="ghost" size="sm" aria-label="Remove condition" onClick={() => setConds(conds.filter((_, j) => j !== i))}><X className="size-4" /></Button>
          </div>
        ))}
        {conds.length < 10 && <div><Button variant="ghost" size="sm" className="-ml-3" onClick={() => setConds([...conds, { fact: "contract_value", op: "gt", value: "" }])}><Plus className="size-3.5" aria-hidden />Add condition</Button></div>}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-[13px] font-medium text-ink-2 mb-1">Required approvers <span className="font-normal text-muted">(all rules; requesters never approve their own request)</span></legend>
        {rules.map((r, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 [&>select]:w-44">
            <Select value={r.kind} aria-label="Approver type" onChange={(e) => setRules(rules.map((x, j) => (j === i ? (e.target.value === "role" ? { kind: "role", role: "LEGAL_ADMIN", count: 1 } : { kind: "user", userId: members[0]?.userId ?? "" }) : x)))}>
              <option value="role">Any with role</option><option value="user">Named person</option>
            </Select>
            {r.kind === "role" ? (
              <>
                <Select value={r.role} aria-label="Role" onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...r, role: e.target.value } : x)))}>{ROLES.map((x) => <option key={x} value={x}>{pretty(x)}</option>)}</Select>
                <div className="w-20"><Input type="number" min={1} max={5} value={r.count} aria-label="Number of approvals" onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...r, count: Math.max(1, Math.min(5, Number(e.target.value) || 1)) } : x)))} /></div>
                <span className="text-xs text-muted">approval(s)</span>
              </>
            ) : (
              <Select value={r.userId} aria-label="Person" onChange={(e) => setRules(rules.map((x, j) => (j === i ? { kind: "user", userId: e.target.value } : x)))}>{members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}</Select>
            )}
            {rules.length > 1 && <Button variant="ghost" size="sm" aria-label="Remove approver rule" onClick={() => setRules(rules.filter((_, j) => j !== i))}><X className="size-4" /></Button>}
          </div>
        ))}
        {rules.length < 5 && <div><Button variant="ghost" size="sm" className="-ml-3" onClick={() => setRules([...rules, { kind: "role", role: "LAWYER", count: 1 }])}><Plus className="size-3.5" aria-hidden />Add approver rule</Button></div>}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-[13px] font-medium text-ink-2 mb-1">Decision deadline <span className="font-normal text-muted">(optional)</span></legend>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-24"><Input type="number" min={1} max={720} value={sla.hours} aria-label="Deadline in hours" placeholder="—" onChange={(e) => setSla({ ...sla, hours: e.target.value })} /></div>
          <span className="text-xs text-muted">hours after submission. When it passes, notify</span>
          <div className="w-48">
            <Select value={sla.escalateTo} aria-label="Escalate to role" disabled={!sla.hours} onChange={(e) => setSla({ ...sla, escalateTo: e.target.value })}>
              <option value="">pending approvers only</option>
              {ROLES.map((x) => <option key={x} value={x}>pending approvers and {pretty(x).toLowerCase()}s</option>)}
            </Select>
          </div>
        </div>
        <p className="text-xs text-muted">Escalation sends a notice; it never changes who may approve.</p>
      </fieldset>
      <input type="hidden" name="definition" value={def} />
    </>
  );

  if (existing) {
    return (
      <ActionForm action={saveDraftAction} resetOnSuccess={false}>
        <input type="hidden" name="policyId" value={existing.policyId} />
        {body}
        <div><Submit variant="secondary">Save as draft</Submit></div>
      </ActionForm>
    );
  }
  return (
    <ActionForm action={createPolicyAction} onSuccess={() => { setConds([]); setRules([{ kind: "role", role: "LEGAL_ADMIN", count: 1 }]); setSla({ hours: "", escalateTo: "" }); }}>
      <div className="grid sm:grid-cols-2 gap-4">
        <F label="Policy name" name="name" required>{(p) => <Input {...p} maxLength={160} placeholder="e.g. High-value contract sign-off" />}</F>
        <F label="Applies to" name="trigger" required>{(p) => <Select {...p}>{triggers.map((t) => <option key={t} value={t}>{pretty(t)}</option>)}</Select>}</F>
      </div>
      <F label="Description" name="description">{(p) => <Textarea {...p} rows={2} maxLength={2000} />}</F>
      {body}
      <div><Submit>Create draft policy</Submit></div>
    </ActionForm>
  );
}

export function ActivatePolicy({ versionId }: { versionId: string }) {
  return <ActionButton action={activatePolicyAction} fields={{ versionId }} variant="primary" confirm="Activate this policy version? It becomes immutable; new requests will be evaluated against it.">Activate draft</ActionButton>;
}
