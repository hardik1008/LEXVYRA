"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formMutation } from "@/server/action-helpers";
import { formToObject, orgAction, type ActionState } from "@/server/actions";
import { activatePolicyVersion, cancelRequest, createPolicy, createPolicySchema, createRequest, decide, decideSchema, requestSchema, reviseSchema, savePolicyDraft } from "@/server/domain/approvals";

export async function createPolicyAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "policies.edit", schema: createPolicySchema, action: "policy.create", revalidate: "/approvals/policies", success: "Draft policy created. Activate it to start routing approvals." }, ({ tx, actor, input }) => createPolicy(tx, actor, input));
}
export async function saveDraftAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "policies.edit", schema: reviseSchema, action: "policy.draft_save", revalidate: "/approvals/policies", success: "Draft saved." }, ({ tx, actor, input }) => savePolicyDraft(tx, actor, input));
}
export async function activatePolicyAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "policies.activate", schema: z.object({ versionId: z.string().uuid() }), action: "policy.activate", revalidate: "/approvals/policies" }, ({ tx, actor, input }) => activatePolicyVersion(tx, actor, input.versionId));
}
export async function createRequestAction(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await orgAction({ permission: "approvals.request", schema: requestSchema, action: "approval.request" }, formToObject(form), ({ tx, ctx, input }) =>
    createRequest(tx, { userId: ctx.user.id, role: ctx.role, orgId: ctx.orgId }, input));
  if (!r.ok) return r;
  redirect(`/approvals/${r.data.id}`);
}
export async function decideAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: null, schema: decideSchema, action: "approval.decide", revalidate: [`/approvals/${String(form.get("requestId") ?? "")}`, "/approvals", "/home"], success: "Decision recorded." }, ({ tx, actor, input }) => decide(tx, actor, input));
}
export async function cancelRequestAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "approvals.request", schema: z.object({ requestId: z.string().uuid() }), action: "approval.cancel", revalidate: [`/approvals/${String(form.get("requestId") ?? "")}`, "/approvals"] }, ({ tx, actor, input }) => cancelRequest(tx, actor, input.requestId));
}
