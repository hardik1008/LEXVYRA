"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formMutation } from "@/server/action-helpers";
import { formToObject, orgAction, type ActionState } from "@/server/actions";
import { activateVersion, addPosition, createPlaybook, createPlaybookSchema, createRevision, positionSchema, removePosition } from "@/server/domain/playbooks";

export async function createPlaybookAction(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await orgAction({ permission: "playbooks.edit", schema: createPlaybookSchema, action: "playbook.create" }, formToObject(form), ({ tx, ctx, input }) =>
    createPlaybook(tx, { userId: ctx.user.id, role: ctx.role, orgId: ctx.orgId }, input));
  if (!r.ok) return r;
  redirect(`/playbooks/${r.data.id}`);
}
const p = (f: FormData) => `/playbooks/${String(f.get("playbookId") ?? "")}`;
export async function addPositionAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "playbooks.edit", schema: positionSchema, action: "playbook.position_add", revalidate: p(form) }, ({ tx, actor, input }) => addPosition(tx, actor, input));
}
export async function removePositionAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "playbooks.edit", schema: z.object({ versionId: z.string().uuid(), positionId: z.string().uuid() }), action: "playbook.position_remove", revalidate: p(form) }, ({ tx, actor, input }) => removePosition(tx, actor, input.versionId, input.positionId));
}
export async function activateAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "playbooks.activate", schema: z.object({ versionId: z.string().uuid() }), action: "playbook.activate", revalidate: [p(form), "/playbooks"], success: "Version activated." }, ({ tx, actor, input }) => activateVersion(tx, actor, input.versionId));
}
export async function reviseAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "playbooks.edit", schema: z.object({ playbookId: z.string().uuid(), changeSummary: z.string().trim().min(3, "Summarise what this revision will change.").max(300) }), action: "playbook.revise", revalidate: p(form) }, ({ tx, actor, input }) => createRevision(tx, actor, input.playbookId, input.changeSummary));
}
