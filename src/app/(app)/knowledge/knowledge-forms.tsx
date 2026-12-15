"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ActionButton, ActionForm, F, Submit } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { createMemoryAction, resolveAction, supersedeAction, verifyMemoryAction } from "./actions";

const CLASSES = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"];
const pretty = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export function NewMemory() {
  const [open, setOpen] = useState(false);
  if (!open) return <Button onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />Add knowledge</Button>;
  return (
    <div className="w-full sm:w-[560px] rounded-lg border border-line bg-surface p-5 shadow-sm">
      <ActionForm action={createMemoryAction} onSuccess={() => setOpen(false)}>
        <div className="grid sm:grid-cols-[1fr_160px] gap-4">
          <F label="Subject" name="subject" required hint="Records with the same subject are compared for contradictions.">{(p) => <Input {...p} maxLength={120} placeholder="e.g. Fiscal year end" />}</F>
          <F label="Type" name="kind" required>{(p) => <Select {...p}><option value="FACT">Fact</option><option value="PREFERENCE">Preference</option></Select>}</F>
        </div>
        <F label="Statement" name="statement" required>{(p) => <Textarea {...p} rows={3} maxLength={2000} placeholder="e.g. Our fiscal year ends on 31 March." />}</F>
        <div className="grid sm:grid-cols-2 gap-4">
          <F label="Source" name="sourceReference" hint="Document, resolution or person this comes from.">{(p) => <Input {...p} maxLength={300} />}</F>
          <F label="Effective date" name="effectiveDate">{(p) => <Input {...p} type="date" />}</F>
        </div>
        <F label="Supporting passage" name="sourcePassage">{(p) => <Textarea {...p} rows={2} maxLength={2000} />}</F>
        <F label="Confidentiality" name="classification" required>{(p) => <Select {...p} defaultValue="INTERNAL">{CLASSES.map((c) => <option key={c} value={c}>{pretty(c)}</option>)}</Select>}</F>
        <div className="flex gap-2"><Submit>Record</Submit><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
      </ActionForm>
    </div>
  );
}

export function VerifyButton({ id }: { id: string }) {
  return <ActionButton action={verifyMemoryAction} fields={{ id }} confirm="Confirm you have checked this statement against its source.">Verify</ActionButton>;
}

export function SupersedeForm({ recordId }: { recordId: string }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>Update</Button>;
  return (
    <div className="mt-3 w-full">
      <ActionForm action={supersedeAction} onSuccess={() => setOpen(false)}>
        <input type="hidden" name="recordId" value={recordId} />
        <F label="New statement" name="statement" required>{(p) => <Textarea {...p} rows={2} maxLength={2000} />}</F>
        <F label="Source" name="sourceReference">{(p) => <Input {...p} maxLength={300} />}</F>
        <div className="flex gap-2"><Submit size="sm">Save update</Submit><Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button></div>
      </ActionForm>
    </div>
  );
}

export function ResolveForm({ conflictId, records }: { conflictId: string; records: { id: string; statement: string; meta: string }[] }) {
  return (
    <ActionForm action={resolveAction}>
      <input type="hidden" name="conflictId" value={conflictId} />
      <fieldset className="flex flex-col gap-2">
        <legend className="text-[13px] font-medium text-ink-2 mb-1">Which statement is correct?</legend>
        {records.map((r, i) => (
          <label key={r.id} className="flex gap-3 items-start rounded-md border border-line p-3 cursor-pointer has-[:checked]:border-forest has-[:checked]:bg-forest-50/50">
            <input type="radio" name="keepRecordId" value={r.id} required defaultChecked={i === 0} className="mt-1 accent-[var(--color-forest)]" />
            <span><span className="block text-[14px]">{r.statement}</span><span className="block text-xs text-muted mt-0.5">{r.meta}</span></span>
          </label>
        ))}
      </fieldset>
      <F label="Resolution note" name="note" required>{(p) => <Input {...p} maxLength={1000} placeholder="e.g. Board resolution of 12 May confirms the change." />}</F>
      <div><Submit size="sm">Resolve</Submit></div>
    </ActionForm>
  );
}
