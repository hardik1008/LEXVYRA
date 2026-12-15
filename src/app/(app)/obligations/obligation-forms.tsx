"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ActionForm, F, Submit } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { closeObligationAction, createObligationAction } from "./actions";

const pretty = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replaceAll("_", " ");

export function NewObligation({ types, members, matters, entities }: {
  types: readonly string[];
  members: { userId: string; name: string }[];
  matters: { id: string; reference: string; title: string }[];
  entities: { id: string; legalName: string }[];
}) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />Add obligation</Button>;
  return (
    <div className="w-full sm:w-[600px] rounded-lg border border-line bg-surface p-5 shadow-sm">
      <ActionForm action={createObligationAction} onSuccess={() => setOpen(false)}>
        <F label="Title" name="title" required>{(p) => <Input {...p} maxLength={200} placeholder="e.g. Annual return filing" />}</F>
        <div className="grid sm:grid-cols-3 gap-4">
          <F label="Type" name="obligationType" required>{(p) => <Select {...p}>{types.map((t) => <option key={t} value={t}>{pretty(t)}</option>)}</Select>}</F>
          <F label="Due date" name="dueDate" required>{(p) => <Input {...p} type="date" />}</F>
          <F label="Remind (days before)" name="reminderDaysBefore" required>{(p) => <Input {...p} type="number" min={0} max={365} defaultValue={14} />}</F>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <F label="Owner" name="ownerUserId">{(p) => <Select {...p} defaultValue=""><option value="">Unassigned</option>{members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}</Select>}</F>
          <F label="Confidentiality" name="classification" required>{(p) => <Select {...p} defaultValue="INTERNAL">{["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"].map((c) => <option key={c} value={c}>{pretty(c)}</option>)}</Select>}</F>
          <F label="Matter" name="matterId">{(p) => <Select {...p} defaultValue=""><option value="">None</option>{matters.map((m) => <option key={m.id} value={m.id}>{m.reference} · {m.title}</option>)}</Select>}</F>
          <F label="Entity" name="entityId">{(p) => <Select {...p} defaultValue=""><option value="">None</option>{entities.map((e) => <option key={e.id} value={e.id}>{e.legalName}</option>)}</Select>}</F>
        </div>
        <F label="Details" name="description">{(p) => <Textarea {...p} rows={3} maxLength={3000} placeholder="Source clause, filing reference, what must be done." />}</F>
        <p className="text-xs text-muted">Reminders appear on Home and here. Email delivery is not configured in this deployment.</p>
        <div className="flex gap-2"><Submit>Save</Submit><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
      </ActionForm>
    </div>
  );
}

export function CloseObligation({ id, canWaive }: { id: string; canWaive: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>Close</Button>;
  return (
    <div className="mt-3 w-full max-w-lg">
      <ActionForm action={closeObligationAction} onSuccess={() => setOpen(false)}>
        <input type="hidden" name="obligationId" value={id} />
        <F label="Note" name="note" required>{(p) => <Input {...p} maxLength={2000} placeholder="How it was satisfied, or why it is waived." />}</F>
        <div className="flex gap-2">
          <Submit size="sm" name="outcome" value="COMPLETED">Mark complete</Submit>
          {canWaive && <Submit size="sm" variant="secondary" name="outcome" value="WAIVED">Waive</Submit>}
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
        </div>
      </ActionForm>
    </div>
  );
}
