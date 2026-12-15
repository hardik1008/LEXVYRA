"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formMutation } from "@/server/action-helpers";
import { mapActionError, type ActionState } from "@/server/actions";
import { getOrgContext } from "@/server/tenancy/context";
import { hasPermission } from "@/server/permissions/policy";
import { askSchema, askVyra, markReviewed } from "@/server/domain/vyra";

export async function askAction(_: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getOrgContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };
  if (!hasPermission(ctx.role, "vyra.use")) return { ok: false, error: "You do not have permission to use VYRA." };
  const parsed = askSchema.safeParse({ question: form.get("question") });
  if (!parsed.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: { question: parsed.error.issues.map((i) => i.message) } };
  let id: string;
  try {
    id = (await askVyra({ userId: ctx.user.id, role: ctx.role, orgId: ctx.orgId }, parsed.data.question)).executionId;
  } catch (e) {
    return mapActionError(ctx, "vyra.ask", e);
  }
  redirect(`/vyra/${id}`);
}

export async function markReviewedAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "memory.verify", schema: z.object({ id: z.string().uuid() }), action: "vyra.review", revalidate: [`/vyra/${String(form.get("id") ?? "")}`, "/vyra"], success: "Marked as reviewed." }, ({ tx, actor, input }) => markReviewed(tx, actor, input.id));
}
