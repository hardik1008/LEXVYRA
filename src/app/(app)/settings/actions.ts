"use server";
import { z } from "zod";
import { formMutation } from "@/server/action-helpers";
import type { ActionState } from "@/server/actions";
import { capabilities, env } from "@/server/env";
import { sendEmail } from "@/server/email";
import { getOrgContext } from "@/server/tenancy/context";
import { ROLES } from "@/server/permissions/policy";
import { orgSettingsSchema, updateOrgSettings } from "@/server/domain/company";
import { changeMemberRole, createInvitation, inviteSchema, revokeInvitation, revokeMembership } from "@/server/domain/organizations";

export async function updateOrgAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "org.manage", schema: orgSettingsSchema, action: "organization.update", revalidate: ["/settings", "/", "/home"], success: "Settings saved." }, ({ tx, actor, input }) => updateOrgSettings(tx, actor, input));
}
export async function inviteAction(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await formMutation(form, { permission: "members.manage", schema: inviteSchema, action: "invitation.create", revalidate: "/settings/members" }, ({ tx, actor, input }) => createInvitation(tx, actor, input));
  if (!r || !r.ok || !r.data) return r;
  // Only the hash is stored; the link exists here once.
  const link = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/invite/${r.data.token}`;
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  let delivered = false;
  if (capabilities.emailDelivery) {
    const ctx = await getOrgContext();
    const res = await sendEmail({
      to: email,
      subject: `You're invited to ${ctx?.org.name ?? "a LEXVYRA workspace"}`,
      text: `${ctx?.user.name ?? "A colleague"} invited you to join ${ctx?.org.name ?? "their organisation"} on LEXVYRA.\n\nSign in or create an account with this email address (${email}) to accept. The invitation expires in 7 days.`,
      action: { label: "Accept invitation", url: link },
    });
    delivered = res.delivered;
  }
  return {
    ok: true,
    message: delivered
      ? `Invitation emailed to ${email}. You can also copy the link now — it will not be shown again.`
      : capabilities.emailDelivery
        ? "The invitation was created but the email could not be sent. Copy the link now and share it yourself — it will not be shown again."
        : "Invitation created. Email delivery is not configured, so copy the link now and send it yourself — it will not be shown again.",
    data: { link },
  };
}
export async function revokeInviteAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "members.manage", schema: z.object({ id: z.string().uuid() }), action: "invitation.revoke", revalidate: "/settings/members" }, ({ tx, actor, input }) => revokeInvitation(tx, actor, input.id));
}
export async function changeRoleAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "members.manage", schema: z.object({ id: z.string().uuid(), role: z.enum(ROLES) }), action: "membership.role_change", revalidate: "/settings/members", success: "Role updated." }, ({ tx, actor, input }) => changeMemberRole(tx, actor, input.id, input.role));
}
export async function revokeMemberAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "members.manage", schema: z.object({ id: z.string().uuid() }), action: "membership.revoke", revalidate: "/settings/members" }, ({ tx, actor, input }) => revokeMembership(tx, actor, input.id));
}
