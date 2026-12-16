"use client";

import { ActionButton, ActionForm, F, Submit } from "@/components/ui/action-form";
import { Input, Select, Textarea } from "@/components/ui/field";
import { humanize } from "@/lib/format";
import { addGovernanceAction, addOfficerAction, ceaseOfficerAction } from "../actions";

export function OfficerForm({ entityId, roles }: { entityId: string; roles: readonly string[] }) {
  return (
    <ActionForm action={addOfficerAction} className="gap-3">
      <input type="hidden" name="entityId" value={entityId} />
      <div className="grid sm:grid-cols-[1fr_12rem] gap-3">
        <F label="Name" name="personName" required>{(p) => <Input {...p} maxLength={200} />}</F>
        <F label="Role" name="role" required>{(p) => <Select {...p}>{roles.map((r) => <option key={r} value={r}>{humanize(r)}</option>)}</Select>}</F>
      </div>
      <div className="max-w-[12rem]"><F label="Appointed on" name="appointedOn">{(p) => <Input {...p} type="date" />}</F></div>
      <div><Submit variant="secondary" size="sm">Add officer</Submit></div>
    </ActionForm>
  );
}

export function CeaseOfficer({ entityId, officerId, today }: { entityId: string; officerId: string; today: string }) {
  return <ActionButton action={ceaseOfficerAction} fields={{ entityId, officerId, ceasedOn: today }} variant="ghost" confirm="Record that this person ceased to hold office today?">Ceased</ActionButton>;
}

export function GovernanceForm({ entityId, kinds, documents }: { entityId: string; kinds: readonly string[]; documents: { id: string; title: string }[] }) {
  return (
    <ActionForm action={addGovernanceAction} className="gap-3">
      <input type="hidden" name="entityId" value={entityId} />
      <div className="grid sm:grid-cols-[12rem_1fr_10rem] gap-3">
        <F label="Type" name="kind" required>{(p) => <Select {...p}>{kinds.map((k) => <option key={k} value={k}>{humanize(k)}</option>)}</Select>}</F>
        <F label="Title" name="title" required>{(p) => <Input {...p} maxLength={200} placeholder="e.g. Approval of FY accounts" />}</F>
        <F label="Date" name="heldOn" required>{(p) => <Input {...p} type="date" />}</F>
      </div>
      <F label="Summary of decisions" name="summary">{(p) => <Textarea {...p} rows={3} maxLength={4000} />}</F>
      <F label="Minutes or filing" name="documentId" hint="Link a document from the vault. Only people who can open it will see it.">
        {(p) => <Select {...p}><option value="">None</option>{documents.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</Select>}
      </F>
      <div><Submit variant="secondary" size="sm">Add record</Submit></div>
    </ActionForm>
  );
}
