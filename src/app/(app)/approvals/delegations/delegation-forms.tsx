"use client";

import { ActionButton, ActionForm, F, Submit } from "@/components/ui/action-form";
import { Input, Select } from "@/components/ui/field";
import { humanize } from "@/lib/format";
import { createDelegationAction, revokeDelegationAction } from "../actions";

export function DelegationForm({ members, today }: { members: { userId: string; name: string; role: string }[]; today: string }) {
  return (
    <ActionForm action={createDelegationAction} className="gap-3">
      <F label="Delegate to" name="delegateUserId" required>{(p) => <Select {...p}>{members.map((m) => <option key={m.userId} value={m.userId}>{m.name} · {humanize(m.role)}</option>)}</Select>}</F>
      <div className="grid grid-cols-2 gap-3">
        <F label="From" name="startsOn" required>{(p) => <Input {...p} type="date" min={today} defaultValue={today} />}</F>
        <F label="Until (inclusive)" name="endsOn" required hint="At most 90 days.">{(p) => <Input {...p} type="date" min={today} />}</F>
      </div>
      <F label="Reason" name="reason">{(p) => <Input {...p} maxLength={500} placeholder="e.g. Annual leave" />}</F>
      <div><Submit variant="secondary">Delegate my approvals</Submit></div>
    </ActionForm>
  );
}

export function RevokeDelegation({ id, label }: { id: string; label: string }) {
  return <ActionButton action={revokeDelegationAction} fields={{ id }} variant="ghost" confirm={`${label}?`}>{label}</ActionButton>;
}
