"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { acceptInvitationAction } from "./actions";

export function AcceptForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(acceptInvitationAction, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />
      {state && !state.ok && <p role="alert" className="text-[13px] text-danger">{state.error}</p>}
      <Button type="submit" loading={pending} className="self-start">Accept invitation</Button>
    </form>
  );
}
