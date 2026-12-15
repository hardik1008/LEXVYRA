"use client";

import { ActionForm, F, Submit } from "@/components/ui/action-form";
import { Input, Select, Textarea } from "@/components/ui/field";
import { createMatterAction } from "../actions";

const CLASS_HELP: Record<string, string> = {
  RESTRICTED: "Only people you add as participants can see this matter — including administrators.",
  CONFIDENTIAL: "Participants plus lawyers and legal administrators.",
  INTERNAL: "Any member of the organisation except external counsel.",
  PUBLIC: "Any member of the organisation except external counsel.",
};

export function MatterForm({ types, priorities, jurisdictions }: { types: readonly string[]; priorities: readonly string[]; jurisdictions: { code: string; name: string }[] }) {
  return (
    <ActionForm action={createMatterAction} resetOnSuccess={false}>
      <F label="Title" name="title" required>{(p) => <Input {...p} maxLength={200} placeholder="e.g. Supply agreement with Acme GmbH" />}</F>
      <div className="grid sm:grid-cols-2 gap-4">
        <F label="Matter type" name="matterType" required>{(p) => <Select {...p}>{types.map((t) => <option key={t}>{t}</option>)}</Select>}</F>
        <F label="Priority" name="priority" required>{(p) => <Select {...p} defaultValue="NORMAL">{priorities.map((t) => <option key={t} value={t}>{t.charAt(0) + t.slice(1).toLowerCase()}</option>)}</Select>}</F>
      </div>
      <F label="Confidentiality" name="classification" required hint={CLASS_HELP.RESTRICTED}>
        {(p) => (
          <Select {...p} defaultValue="RESTRICTED" onChange={(e) => {
            const hint = document.getElementById(`${p.id}-h`);
            if (hint) hint.textContent = CLASS_HELP[e.target.value];
          }}>
            <option value="RESTRICTED">Restricted (default)</option>
            <option value="CONFIDENTIAL">Confidential</option>
            <option value="INTERNAL">Internal</option>
          </Select>
        )}
      </F>
      <div className="grid sm:grid-cols-2 gap-4">
        <F label="Counterparty" name="counterparty">{(p) => <Input {...p} maxLength={200} />}</F>
        <F label="Jurisdiction" name="jurisdictionCode">{(p) => <Select {...p} defaultValue=""><option value="">Not specified</option>{jurisdictions.map((j) => <option key={j.code} value={j.code}>{j.name}</option>)}</Select>}</F>
      </div>
      <F label="Target date" name="dueDate">{(p) => <Input {...p} type="date" className="sm:w-56" />}</F>
      <F label="Description" name="description" hint="Background and what is needed. Visible to everyone who can see the matter.">{(p) => <Textarea {...p} rows={5} maxLength={5000} />}</F>
      <div><Submit>Open matter</Submit></div>
    </ActionForm>
  );
}
