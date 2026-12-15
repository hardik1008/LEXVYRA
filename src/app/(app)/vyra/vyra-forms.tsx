"use client";

import { ActionButton, ActionForm, F, Submit } from "@/components/ui/action-form";
import { Textarea } from "@/components/ui/field";
import { askAction, markReviewedAction } from "./actions";

export function AskForm({ ready }: { ready: boolean }) {
  return (
    <ActionForm action={askAction} resetOnSuccess={false}>
      <F label="Question" name="question" required hint={ready ? "VYRA answers only from your organisation's records that you are allowed to see, and cites each one." : "No AI provider is configured. VYRA will still show you which of your records match, so you can read them directly."}>
        {(p) => <Textarea {...p} rows={3} maxLength={2000} placeholder="e.g. Who can sign contracts above 100,000 on behalf of the company?" />}
      </F>
      <div><Submit>{ready ? "Ask VYRA" : "Find relevant records"}</Submit></div>
    </ActionForm>
  );
}

export function ReviewButton({ id }: { id: string }) {
  return <ActionButton action={markReviewedAction} fields={{ id }} variant="primary" confirm="Confirm you have checked this answer against the cited records.">Mark as reviewed</ActionButton>;
}
