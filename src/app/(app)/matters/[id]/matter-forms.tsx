"use client";

import { ActionButton, ActionForm, F, Submit } from "@/components/ui/action-form";
import { Input, Select, Textarea } from "@/components/ui/field";
import { humanize } from "@/lib/format";
import {
  addNoteAction, addParticipantAction, addTaskAction, changeClassificationAction, changeStatusAction, removeParticipantAction, toggleTaskAction,
} from "../actions";

export function StatusForm({ matterId, status, version }: { matterId: string; status: string; version: number }) {
  return (
    <ActionForm action={changeStatusAction} resetOnSuccess={false} className="flex-row items-end gap-2">
      <input type="hidden" name="matterId" value={matterId} />
      <input type="hidden" name="version" value={version} />
      <F label="Status" name="status" required>
        {(p) => (
          <Select {...p} defaultValue={status} className="w-36">
            {["INTAKE", "OPEN", "ON_HOLD", "CLOSED"].map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
          </Select>
        )}
      </F>
      <Submit variant="secondary">Update</Submit>
    </ActionForm>
  );
}

export function ClassificationForm({ matterId, classification }: { matterId: string; classification: string }) {
  return (
    <ActionForm action={changeClassificationAction} resetOnSuccess={false} className="flex-row items-end gap-2 flex-wrap">
      <input type="hidden" name="matterId" value={matterId} />
      <F label="Confidentiality" name="classification" required>
        {(p) => (
          <Select {...p} defaultValue={classification} className="w-40">
            {["RESTRICTED", "CONFIDENTIAL", "INTERNAL"].map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
          </Select>
        )}
      </F>
      <Submit variant="secondary" size="sm">Save</Submit>
    </ActionForm>
  );
}

export function TaskForm({ matterId, participants }: { matterId: string; participants: { userId: string; name: string }[] }) {
  return (
    <ActionForm action={addTaskAction} className="grid sm:grid-cols-[1fr_160px_150px_auto] gap-2 items-end">
      <input type="hidden" name="matterId" value={matterId} />
      <F label="New task" name="title" required>{(p) => <Input {...p} maxLength={300} placeholder="What needs doing?" />}</F>
      <F label="Assignee" name="assigneeUserId">{(p) => <Select {...p} defaultValue=""><option value="">Unassigned</option>{participants.map((x) => <option key={x.userId} value={x.userId}>{x.name}</option>)}</Select>}</F>
      <F label="Due" name="dueDate">{(p) => <Input {...p} type="date" />}</F>
      <Submit variant="secondary">Add</Submit>
    </ActionForm>
  );
}

export function TaskToggle({ matterId, taskId, done, title }: { matterId: string; taskId: string; done: boolean; title: string }) {
  return (
    <ActionButton action={toggleTaskAction} fields={{ matterId, taskId, done: done ? "0" : "1" }} variant="ghost" size="sm" className="-ml-2">
      <span aria-hidden className={`size-4 rounded border ${done ? "bg-forest border-forest" : "border-line-strong"} inline-flex items-center justify-center text-white text-[10px]`}>{done ? "✓" : ""}</span>
      <span className="sr-only">{done ? `Reopen task ${title}` : `Complete task ${title}`}</span>
    </ActionButton>
  );
}

export function NoteForm({ matterId }: { matterId: string }) {
  return (
    <ActionForm action={addNoteAction}>
      <input type="hidden" name="matterId" value={matterId} />
      <F label="Add a note" name="body" required>{(p) => <Textarea {...p} rows={3} maxLength={10000} placeholder="Notes are visible to everyone who can see this matter." />}</F>
      <div><Submit variant="secondary" size="sm">Add note</Submit></div>
    </ActionForm>
  );
}

export function ParticipantForm({ matterId, candidates }: { matterId: string; candidates: { userId: string; name: string; role: string }[] }) {
  if (candidates.length === 0) return <p className="text-xs text-muted">Every active member is already on this matter.</p>;
  return (
    <ActionForm action={addParticipantAction} className="gap-3">
      <input type="hidden" name="matterId" value={matterId} />
      <F label="Person" name="userId" required>{(p) => <Select {...p}>{candidates.map((c) => <option key={c.userId} value={c.userId}>{c.name} · {humanize(c.role)}</option>)}</Select>}</F>
      <div className="grid grid-cols-2 gap-2">
        <F label="Matter role" name="role" required>
          {(p) => <Select {...p} defaultValue="CONTRIBUTOR"><option value="LEAD">Lead</option><option value="CONTRIBUTOR">Contributor</option><option value="OBSERVER">Observer</option><option value="EXTERNAL">External counsel</option></Select>}
        </F>
        <F label="Access until" name="accessExpiresAt" hint="Recommended for external counsel.">{(p) => <Input {...p} type="date" />}</F>
      </div>
      <div><Submit variant="secondary" size="sm">Add participant</Submit></div>
    </ActionForm>
  );
}

export function RemoveParticipant({ matterId, participantId, name }: { matterId: string; participantId: string; name: string }) {
  return (
    <ActionButton action={removeParticipantAction} fields={{ matterId, participantId }} variant="ghost" size="sm" confirm={`Remove ${name} from this matter? They will lose access immediately.`}>
      Remove
    </ActionButton>
  );
}
