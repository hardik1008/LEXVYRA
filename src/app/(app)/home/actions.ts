"use server";
import { z } from "zod";
import { formMutation } from "@/server/action-helpers";
import type { ActionState } from "@/server/actions";
import { completeOnboarding } from "@/server/domain/dashboard";

export async function completeOnboardingAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "org.manage", schema: z.object({}), action: "organization.onboarding_complete", revalidate: ["/home", "/onboarding"] }, ({ tx, actor }) => completeOnboarding(tx, actor));
}
