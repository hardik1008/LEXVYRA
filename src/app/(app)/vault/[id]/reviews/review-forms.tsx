"use client";

import { ActionButton, ActionForm, F, Submit } from "@/components/ui/action-form";
import { Select, Textarea } from "@/components/ui/field";
import { decideFindingAction, signOffAction, startReviewAction } from "./actions";

export function StartReviewForm({ documentId, playbooks }: { documentId: string; playbooks: { id: string; name: string; contractType: string; version: number }[] }) {
  return (
    <ActionForm action={startReviewAction} className="gap-3">
      <input type="hidden" name="documentId" value={documentId} />
      <F label="Playbook" name="playbookId" required>
        {(p) => <Select {...p}>{playbooks.map((pb) => <option key={pb.id} value={pb.id}>{pb.name} · v{pb.version} · {pb.contractType}</option>)}</Select>}
      </F>
      <div><Submit variant="secondary" size="sm">Review against playbook</Submit></div>
    </ActionForm>
  );
}

export function DecideFinding({ documentId, reviewId, findingId, decision }: { documentId: string; reviewId: string; findingId: string; decision: string }) {
  if (decision !== "PENDING") {
    return <ActionButton action={decideFindingAction} fields={{ documentId, reviewId, findingId, decision: "PENDING" }} variant="ghost">Reopen</ActionButton>;
  }
  return (
    <ActionForm action={decideFindingAction} className="gap-2">
      <input type="hidden" name="documentId" value={documentId} />
      <input type="hidden" name="reviewId" value={reviewId} />
      <input type="hidden" name="findingId" value={findingId} />
      <F label="Note (optional)" name="note">{(p) => <Textarea {...p} rows={2} maxLength={2000} placeholder="Why you agree or disagree" />}</F>
      <div className="flex gap-2">
        <Submit variant="secondary" size="sm" name="decision" value="ACCEPTED">Accept finding</Submit>
        <Submit variant="ghost" size="sm" name="decision" value="REJECTED">Reject finding</Submit>
      </div>
    </ActionForm>
  );
}

export function SignOff({ documentId, reviewId }: { documentId: string; reviewId: string }) {
  return <ActionButton action={signOffAction} fields={{ documentId, reviewId }} variant="primary" confirm="Sign off this review? Decisions will be locked.">Sign off review</ActionButton>;
}
