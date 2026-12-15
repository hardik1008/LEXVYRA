"use client";

import { ActionForm, F, Submit } from "@/components/ui/action-form";
import { Input, Select, Textarea } from "@/components/ui/field";
import { uploadAction, newVersionAction } from "../actions";

export const ACCEPT = ".pdf,.docx,.doc,.xlsx,.pptx,.odt,.txt,.md,.csv,.rtf,.png,.jpg,.jpeg";

export function UploadForm({ types, matters, defaultMatterId, maxMb }: { types: readonly string[]; matters: { id: string; reference: string; title: string }[]; defaultMatterId?: string; maxMb: number }) {
  return (
    <ActionForm action={uploadAction} resetOnSuccess={false}>
      <F label="File" name="file" required hint={`PDF, Word, Excel, PowerPoint, OpenDocument, text, RTF or image. Up to ${maxMb} MB.`}>
        {(p) => <input {...p} type="file" accept={ACCEPT} className="text-sm file:mr-3 file:rounded-md file:border file:border-line-strong file:bg-surface file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-sunken" />}
      </F>
      <F label="Title" name="title" hint="Defaults to the file name.">{(p) => <Input {...p} maxLength={200} />}</F>
      <div className="grid sm:grid-cols-2 gap-4">
        <F label="Document type" name="documentType" required>{(p) => <Select {...p}>{types.map((t) => <option key={t}>{t}</option>)}</Select>}</F>
        <F label="Confidentiality" name="classification" required hint="Restricted: only you and people you explicitly grant.">
          {(p) => <Select {...p} defaultValue="RESTRICTED"><option value="RESTRICTED">Restricted (default)</option><option value="CONFIDENTIAL">Confidential</option><option value="INTERNAL">Internal</option></Select>}
        </F>
      </div>
      <F label="Matter" name="matterId">
        {(p) => <Select {...p} defaultValue={defaultMatterId ?? ""}><option value="">Not linked</option>{matters.map((m) => <option key={m.id} value={m.id}>{m.reference} · {m.title}</option>)}</Select>}
      </F>
      <label className="flex items-start gap-2 text-[13px] text-ink-2">
        <input type="checkbox" name="grantMatterParticipants" className="mt-0.5 accent-forest" />
        <span>Grant read access to the matter&rsquo;s current participants. Linking alone never grants access.</span>
      </label>
      <div><Submit>Upload and verify</Submit></div>
    </ActionForm>
  );
}

export function NewVersionForm({ documentId }: { documentId: string }) {
  return (
    <ActionForm action={newVersionAction}>
      <input type="hidden" name="documentId" value={documentId} />
      <input type="hidden" name="documentType" value="Other" />
      <F label="New version file" name="file" required>{(p) => <input {...p} type="file" accept={ACCEPT} className="text-sm file:mr-3 file:rounded-md file:border file:border-line-strong file:bg-surface file:px-3 file:py-1.5 file:text-sm" />}</F>
      <F label="What changed" name="changeNote">{(p) => <Textarea {...p} rows={2} maxLength={500} />}</F>
      <div><Submit variant="secondary" size="sm">Add version</Submit></div>
    </ActionForm>
  );
}
