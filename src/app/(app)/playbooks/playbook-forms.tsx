"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { ActionButton, ActionForm, F, Submit } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { Input, Select, Textarea } from "@/components/ui/field";
import { activateAction, addPositionAction, createPlaybookAction, removePositionAction, reviseAction } from "./actions";

export function NewPlaybook({ contractTypes }: { contractTypes: readonly string[] }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />New playbook</Button>;
  return (
    <Card className="p-6 max-w-2xl w-full">
      <ActionForm action={createPlaybookAction} resetOnSuccess={false}>
        <F label="Name" name="name" required>{(p) => <Input {...p} maxLength={160} placeholder="e.g. Customer MSA — standard positions" />}</F>
        <F label="Contract type" name="contractType" required>{(p) => <Select {...p}>{contractTypes.map((t) => <option key={t}>{t}</option>)}</Select>}</F>
        <F label="Purpose" name="description">{(p) => <Textarea {...p} rows={3} maxLength={2000} />}</F>
        <div className="flex gap-2"><Submit>Create draft</Submit><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
      </ActionForm>
    </Card>
  );
}

export function PositionForm({ playbookId, versionId, clauseTypes }: { playbookId: string; versionId: string; clauseTypes: readonly string[] }) {
  return (
    <ActionForm action={addPositionAction}>
      <input type="hidden" name="playbookId" value={playbookId} />
      <input type="hidden" name="versionId" value={versionId} />
      <F label="Clause" name="clauseType" required>{(p) => <Select {...p} className="sm:w-72">{clauseTypes.map((t) => <option key={t}>{t}</option>)}</Select>}</F>
      <F label="Preferred position" name="preferredPosition" required>{(p) => <Textarea {...p} rows={2} maxLength={4000} placeholder="What we ask for first." />}</F>
      <div className="grid sm:grid-cols-2 gap-4">
        <F label="Acceptable fallback" name="fallbackPosition">{(p) => <Textarea {...p} rows={2} maxLength={4000} />}</F>
        <F label="Walk-away / escalate if" name="walkAwayPosition">{(p) => <Textarea {...p} rows={2} maxLength={4000} />}</F>
      </div>
      <F label="Guidance for reviewers" name="guidance">{(p) => <Textarea {...p} rows={2} maxLength={4000} />}</F>
      <div><Submit variant="secondary">Add position</Submit></div>
    </ActionForm>
  );
}

export function RemovePosition({ playbookId, versionId, positionId }: { playbookId: string; versionId: string; positionId: string }) {
  return <ActionButton action={removePositionAction} fields={{ playbookId, versionId, positionId }} variant="ghost" confirm="Remove this position from the draft?">Remove</ActionButton>;
}

export function ActivateButton({ playbookId, versionId }: { playbookId: string; versionId: string }) {
  return <ActionButton action={activateAction} fields={{ playbookId, versionId }} variant="primary" size="md" confirm="Activate this version? It becomes immutable and replaces the current active version.">Activate version</ActionButton>;
}

export function ReviseForm({ playbookId }: { playbookId: string }) {
  return (
    <ActionForm action={reviseAction} className="flex-row items-end gap-2 flex-wrap">
      <input type="hidden" name="playbookId" value={playbookId} />
      <F label="Start a revision" name="changeSummary" required className="flex-1 min-w-[220px]">{(p) => <Input {...p} maxLength={300} placeholder="What will change?" />}</F>
      <Submit variant="secondary">Create draft</Submit>
    </ActionForm>
  );
}
