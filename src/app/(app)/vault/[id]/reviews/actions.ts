"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formMutation } from "@/server/action-helpers";
import { formToObject, NotFoundError, UserError, type ActionState } from "@/server/actions";
import { getOrgContext } from "@/server/tenancy/context";
import { AuthorizationError } from "@/server/permissions/policy";
import { logger } from "@/server/observability/logger";
import { decideFinding, decisionSchema, signOffReview, startReview, startReviewSchema } from "@/server/domain/reviews";

export async function startReviewAction(_: ActionState, form: FormData): Promise<ActionState> {
  const input = startReviewSchema.safeParse(formToObject(form));
  if (!input.success) return { ok: false, error: "Choose a playbook.", fieldErrors: { playbookId: ["Choose a playbook."] } };
  const ctx = await getOrgContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };
  let reviewId: string;
  try {
    const r = await startReview({ userId: ctx.user.id, role: ctx.role, orgId: ctx.orgId }, input.data);
    reviewId = r.reviewId;
    // The model call can take minutes; it runs after the response. If the process
    // stops first, the review stays RUNNING and is shown as interrupted.
    if (r.run) after(r.run);
  } catch (e) {
    if (e instanceof UserError || e instanceof AuthorizationError) return { ok: false, error: e.message };
    if (e instanceof NotFoundError) return { ok: false, error: "Document not found." };
    logger.error("review_start_failed", { error: e });
    return { ok: false, error: "The review could not be started." };
  }
  redirect(`/vault/${input.data.documentId}/reviews/${reviewId}`);
}

const path = (form: FormData) => `/vault/${String(form.get("documentId") ?? "")}/reviews/${String(form.get("reviewId") ?? "")}`;

export async function decideFindingAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "reviews.decide", schema: decisionSchema, action: "review.finding_decide", revalidate: path(form) },
    ({ tx, actor, input }) => decideFinding(tx, actor, input));
}

export async function signOffAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "reviews.decide", schema: z.object({ reviewId: z.string().uuid() }), action: "review.sign_off", revalidate: path(form), success: "Review signed off." },
    ({ tx, actor, input }) => signOffReview(tx, actor, input.reviewId));
}
