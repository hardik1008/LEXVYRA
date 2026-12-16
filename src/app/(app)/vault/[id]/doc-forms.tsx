"use client";

import { ActionButton, ActionForm, F, Submit } from "@/components/ui/action-form";
import { Input, Select } from "@/components/ui/field";
import { humanize } from "@/lib/format";
import { archiveAction, grantAction, holdAction, linkMatterAction, reprocessAction, revokeGrantAction } from "../actions";

export function GrantForm({ documentId, members }: { documentId: string; members: { userId: string; name: string; role: string }[] }) {
  return (
    <ActionForm action={grantAction} className="gap-3">
      <input type="hidden" name="documentId" value={documentId} />
      <F label="Person" name="userId" required>{(p) => <Select {...p}>{members.map((m) => <option key={m.userId} value={m.userId}>{m.name} · {humanize(m.role)}</option>)}</Select>}</F>
      <div className="grid grid-cols-2 gap-2">
        <F label="Access" name="access" required>{(p) => <Select {...p}><option value="READ">Read</option><option value="EDIT">Read & add versions</option></Select>}</F>
        <F label="Until" name="expiresAt" hint="Required for external counsel.">{(p) => <Input {...p} type="date" />}</F>
      </div>
      <div><Submit variant="secondary" size="sm">Grant access</Submit></div>
    </ActionForm>
  );
}

export function RevokeGrant({ documentId, grantId, name }: { documentId: string; grantId: string; name: string }) {
  return <ActionButton action={revokeGrantAction} fields={{ documentId, grantId }} variant="ghost" confirm={`Revoke ${name}'s access?`}>Revoke</ActionButton>;
}

export function ArchiveButton({ documentId, archived }: { documentId: string; archived: boolean }) {
  return (
    <ActionButton action={archiveAction} fields={{ documentId, archived: archived ? "0" : "1" }} confirm={archived ? undefined : "Archive this document? It will be hidden from the vault but kept, with all versions."}>
      {archived ? "Restore" : "Archive"}
    </ActionButton>
  );
}

export function HoldForm({ documentId, onHold }: { documentId: string; onHold: boolean }) {
  if (onHold) return <ActionButton action={holdAction} fields={{ documentId, hold: "off" }} confirm="Release the legal hold on this document?">Release legal hold</ActionButton>;
  return (
    <ActionForm action={holdAction} className="gap-2">
      <input type="hidden" name="documentId" value={documentId} />
      <input type="hidden" name="hold" value="on" />
      <F label="Legal hold reason" name="reason" required>{(p) => <Input {...p} maxLength={500} placeholder="e.g. Anticipated dispute with supplier" />}</F>
      <div><Submit variant="danger" size="sm">Place legal hold</Submit></div>
    </ActionForm>
  );
}

export function LinkMatterForm({ documentId, matters }: { documentId: string; matters: { id: string; reference: string; title: string }[] }) {
  if (!matters.length) return null;
  return (
    <ActionForm action={linkMatterAction} className="flex-row items-end gap-2">
      <input type="hidden" name="documentId" value={documentId} />
      <F label="Link to matter" name="matterId" required className="flex-1">{(p) => <Select {...p}>{matters.map((m) => <option key={m.id} value={m.id}>{m.reference} · {m.title}</option>)}</Select>}</F>
      <Submit variant="secondary">Link</Submit>
    </ActionForm>
  );
}

export function ReprocessButton({ documentId, versionId, label }: { documentId: string; versionId: string; label: string }) {
  return <ActionButton action={reprocessAction} fields={{ documentId, versionId }} variant="secondary">{label}</ActionButton>;
}
