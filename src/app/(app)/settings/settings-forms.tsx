"use client";

import { keepValuesOnSubmit } from "@/lib/use-keep-values";
import { useActionState, useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { ActionButton, ActionForm, F, Submit } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { changeRoleAction, inviteAction, revokeInviteAction, revokeMemberAction, updateOrgAction } from "./actions";

const pretty = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replaceAll("_", " ");

export function OrgSettingsForm({ org, disabled }: { org: { name: string; defaultTimezone: string; defaultCurrency: string; dataRegion: string | null }; disabled: boolean }) {
  const [zones, setZones] = useState<string[]>([org.defaultTimezone]);
  useEffect(() => {
    const all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setZones(Array.from(new Set([org.defaultTimezone, "UTC", ...all])));
  }, [org.defaultTimezone]);
  return (
    <ActionForm action={updateOrgAction} resetOnSuccess={false}>
      <fieldset disabled={disabled} className="flex flex-col gap-4">
        <F label="Organisation name" name="name" required>{(p) => <Input {...p} defaultValue={org.name} maxLength={120} />}</F>
        <div className="grid sm:grid-cols-2 gap-4">
          <F label="Time zone" name="defaultTimezone" required>{(p) => <Select {...p} defaultValue={org.defaultTimezone}>{zones.map((z) => <option key={z} value={z}>{z.replaceAll("_", " ")}</option>)}</Select>}</F>
          <F label="Currency (ISO 4217)" name="defaultCurrency" required>{(p) => <Input {...p} defaultValue={org.defaultCurrency} maxLength={3} pattern="[A-Z]{3}" className="uppercase" />}</F>
        </div>
        <F label="Data region" name="dataRegion" hint="Where this deployment stores your data, as recorded by your administrator. Informational.">{(p) => <Input {...p} defaultValue={org.dataRegion ?? ""} maxLength={60} />}</F>
        {!disabled && <div><Submit>Save settings</Submit></div>}
      </fieldset>
    </ActionForm>
  );
}

export function InviteForm({ roles }: { roles: readonly string[] }) {
  const [state, formAction, pending] = useActionState(inviteAction, null);
  const [copied, setCopied] = useState(false);
  const link = state?.ok ? (state.data as { link: string } | undefined)?.link : undefined;
  const fe = state && !state.ok ? state.fieldErrors : undefined;
  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} onSubmit={keepValuesOnSubmit(formAction)} className="grid sm:grid-cols-[1fr_200px_auto] gap-3 items-end">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="inv-email" className="text-[13px] font-medium text-ink-2">Email</label>
          <Input id="inv-email" name="email" type="email" required maxLength={254} autoComplete="off" aria-invalid={fe?.email ? true : undefined} />
          {fe?.email && <p className="text-xs text-danger">{fe.email[0]}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="inv-role" className="text-[13px] font-medium text-ink-2">Role</label>
          <Select id="inv-role" name="role" defaultValue="MEMBER">{roles.map((r) => <option key={r} value={r}>{pretty(r)}</option>)}</Select>
        </div>
        <Button type="submit" loading={pending}>Create invitation</Button>
      </form>
      {state && !state.ok && <p role="alert" className="text-[13px] text-danger">{state.error}</p>}
      {link && (
        <div className="rounded-md border border-forest-100 bg-forest-50 p-3">
          <p className="text-[13px] text-forest mb-2">{state?.ok && state.message} Email delivery is not configured, so send it to them yourself. It expires in 7 days and works only for that email address.</p>
          <div className="flex gap-2">
            <Input readOnly value={link} aria-label="Invitation link" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
            <Button variant="secondary" onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); }}>{copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? "Copied" : "Copy"}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function RoleSelect({ id, role, roles }: { id: string; role: string; roles: readonly string[] }) {
  return (
    <ActionForm action={changeRoleAction} resetOnSuccess={false} className="flex-row items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <Select name="role" defaultValue={role} aria-label="Role" className="h-8 w-44 text-[13px]">{roles.map((r) => <option key={r} value={r}>{pretty(r)}</option>)}</Select>
      <Submit size="sm" variant="ghost">Save</Submit>
    </ActionForm>
  );
}

export function RevokeMember({ id, name }: { id: string; name: string }) {
  return <ActionButton action={revokeMemberAction} fields={{ id }} variant="ghost" confirm={`Remove ${name} from this organisation? They lose access immediately.`}>Remove</ActionButton>;
}

export function RevokeInvite({ id }: { id: string }) {
  return <ActionButton action={revokeInviteAction} fields={{ id }} variant="ghost" confirm="Revoke this invitation? The link will stop working.">Revoke</ActionButton>;
}
