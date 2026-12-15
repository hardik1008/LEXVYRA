"use server";
import { formMutation } from "@/server/action-helpers";
import type { ActionState } from "@/server/actions";
import { closeObligation, closeSchema, createObligation, obligationSchema } from "@/server/domain/obligations";

export async function createObligationAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "obligations.manage", schema: obligationSchema, action: "obligation.create", revalidate: ["/obligations", "/home"], success: "Obligation recorded." }, ({ tx, actor, input }) => createObligation(tx, actor, input));
}
export async function closeObligationAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "obligations.read", schema: closeSchema, action: "obligation.close", revalidate: ["/obligations", "/home"] }, ({ tx, actor, input }) => closeObligation(tx, actor, input));
}
