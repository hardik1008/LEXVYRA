"use server";
import { z } from "zod";
import { formMutation } from "@/server/action-helpers";
import type { ActionState } from "@/server/actions";
import { env } from "@/server/env";
import { ROLES } from "@/server/permissions/policy";
import { orgSettingsSchema, updateOrgSettings } from "@/server/domain/company";
import { changeMemberRole, createInvitation, inviteSchema, revokeInvitation, revokeMembership } from "@/server/domain/organizations";

export async function updateOrgAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "org.manage", schema: orgSettingsSchema, action: "organization.update", revalidate: ["/settings", "/", "/home"], success: "Settings saved." }, ({ tx, actor, input }) => updateOrgSettings(tx, actor, input));
}
export async function inviteAction(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await formMutation(form, { permission: "members.manage", schema: inviteSchema, action: "invitation.create", revalidate: "/settings/members" }, ({ tx, actor, input }) => createInvitation(tx, actor, input));
  if (!r || !r.ok || !r.data) return r;
  // The link is shown once to the inviter; only its hash is stored.
  return { ok: true, message: "Invitation created. Copy the link now — it will not be shown again.", data: { link: `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/invite/${r.data.token}` } };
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
