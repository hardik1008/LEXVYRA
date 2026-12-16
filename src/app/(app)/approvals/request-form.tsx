"use client";

import { useMemo, useState } from "react";
import { ActionButton, ActionForm, F, Submit } from "@/components/ui/action-form";
import { Input, Select, Textarea } from "@/components/ui/field";
import { cancelRequestAction, createRequestAction, decideAction } from "./actions";

const CLASSES = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"];
const pretty = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replaceAll("_", " ");

export function RequestForm({
  policies, matters, jurisdictions, currency, defaultPolicy, defaultMatter,
}: {
  policies: { id: string; name: string; trigger: string }[];
  matters: { id: string; reference: string; title: string }[];
  jurisdictions: { code: string; name: string }[];
  currency: string;
  defaultPolicy?: string;
  defaultMatter?: string;
}) {
  const [f, setF] = useState({ contract_value: "", term_months: "", classification: "", jurisdiction_code: "", involves_personal_data: "", counterparty_is_new: "" });
  const facts = useMemo(() => {
    const o: Record<string, unknown> = {};
    if (f.contract_value !== "") o.contract_value = Number(f.contract_value);
    if (f.term_months !== "") o.term_months = Number(f.term_months);
    if (f.classification) o.classification = f.classification;
    if (f.jurisdiction_code) o.jurisdiction_code = f.jurisdiction_code;
    if (f.involves_personal_data) o.involves_personal_data = f.involves_personal_data === "yes";
    if (f.counterparty_is_new) o.counterparty_is_new = f.counterparty_is_new === "yes";
    return JSON.stringify(o);
  }, [f]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const yn = (k: "involves_personal_data" | "counterparty_is_new", label: string) => (
    <F label={label} name={`f_${k}`}>{(p) => <Select {...p} value={f[k]} onChange={set(k)}><option value="">Not stated</option><option value="yes">Yes</option><option value="no">No</option></Select>}</F>
  );
  return (
    <ActionForm action={createRequestAction} resetOnSuccess={false}>
      <F label="Policy" name="policyId" required>{(p) => <Select {...p} defaultValue={defaultPolicy}>{policies.map((x) => <option key={x.id} value={x.id}>{x.name} · {pretty(x.trigger)}</option>)}</Select>}</F>
      <F label="Title" name="title" required>{(p) => <Input {...p} maxLength={200} placeholder="e.g. Sign master services agreement with supplier" />}</F>
      <F label="Summary" name="summary" hint="What is being approved and why. Approvers see this alongside the facts.">{(p) => <Textarea {...p} rows={4} maxLength={4000} />}</F>
      <F label="Related matter" name="matterId">{(p) => <Select {...p} defaultValue={defaultMatter ?? ""}><option value="">None</option>{matters.map((m) => <option key={m.id} value={m.id}>{m.reference} · {m.title}</option>)}</Select>}</F>
      <fieldset className="flex flex-col gap-4 border-t border-line pt-4">
        <legend className="text-[13px] font-medium text-ink-2">Facts <span className="font-normal text-muted">— the policy is evaluated only against what you state here. A condition on an unstated fact fails closed.</span></legend>
        <div className="grid sm:grid-cols-2 gap-4">
          <F label={`Contract value (${currency})`} name="f_contract_value">{(p) => <Input {...p} type="number" min="0" step="any" value={f.contract_value} onChange={set("contract_value")} />}</F>
          <F label="Term (months)" name="f_term_months">{(p) => <Input {...p} type="number" min="0" max="1200" step="1" value={f.term_months} onChange={set("term_months")} />}</F>
          <F label="Confidentiality" name="f_classification">{(p) => <Select {...p} value={f.classification} onChange={set("classification")}><option value="">Not stated</option>{CLASSES.map((c) => <option key={c} value={c}>{pretty(c)}</option>)}</Select>}</F>
          <F label="Jurisdiction" name="f_jurisdiction_code">{(p) => <Select {...p} value={f.jurisdiction_code} onChange={set("jurisdiction_code")}><option value="">Not stated</option>{jurisdictions.map((j) => <option key={j.code} value={j.code}>{j.name}</option>)}</Select>}</F>
          {yn("involves_personal_data", "Involves personal data")}
          {yn("counterparty_is_new", "New counterparty")}
        </div>
      </fieldset>
      <input type="hidden" name="facts" value={facts} />
      <div><Submit>Submit for approval</Submit></div>
    </ActionForm>
  );
}

export function DecisionForm({ requestId, actAs }: { requestId: string; actAs: { userId: string; name: string | null; delegated: boolean }[] }) {
  const own = actAs.find((x) => !x.delegated);
  const delegated = actAs.filter((x) => x.delegated);
  return (
    <ActionForm action={decideAction}>
      <input type="hidden" name="requestId" value={requestId} />
      {delegated.length > 0 && (
        <F label="Decide as" name="onBehalfOf" required hint="A delegated decision is recorded under your name, on behalf of the delegator.">
          {(p) => <Select {...p}>{own && <option value="">Yourself</option>}{delegated.map((d) => <option key={d.userId} value={d.userId}>On behalf of {d.name}</option>)}</Select>}
        </F>
      )}
      <F label="Reason" name="reason" required hint="Recorded permanently in the approval history.">{(p) => <Textarea {...p} rows={3} maxLength={2000} />}</F>
      <div className="flex gap-2">
        <Submit name="decision" value="APPROVE">Approve</Submit>
        <Submit name="decision" value="REJECT" variant="danger">Reject</Submit>
      </div>
    </ActionForm>
  );
}

export function CancelRequest({ requestId }: { requestId: string }) {
  return <ActionButton action={cancelRequestAction} fields={{ requestId }} confirm="Cancel this approval request?">Cancel request</ActionButton>;
}
