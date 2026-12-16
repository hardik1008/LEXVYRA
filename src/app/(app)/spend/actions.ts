"use server";
import { formMutation } from "@/server/action-helpers";
import type { ActionState } from "@/server/actions";
import { addFirm, budgetSchema, firmSchema, invoiceSchema, recordInvoice, reviewInvoice, reviewSchema, setMatterBudget } from "@/server/domain/spend";

export async function addFirmAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "spend.manage", schema: firmSchema, action: "spend.firm_add", revalidate: "/spend", success: "Firm added." }, ({ tx, actor, input }) => addFirm(tx, actor, input));
}
export async function recordInvoiceAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "spend.manage", schema: invoiceSchema, action: "spend.invoice_record", revalidate: "/spend", success: "Invoice recorded. Someone else must approve it." }, ({ tx, actor, input }) => recordInvoice(tx, actor, input));
}
export async function reviewInvoiceAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "spend.manage", schema: reviewSchema, action: "spend.invoice_review", revalidate: "/spend" }, ({ tx, actor, input }) => reviewInvoice(tx, actor, input));
}
export async function setBudgetAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "spend.manage", schema: budgetSchema, action: "spend.budget_set", revalidate: "/spend", success: "Budget saved." }, ({ tx, actor, input }) => setMatterBudget(tx, actor, input));
}
