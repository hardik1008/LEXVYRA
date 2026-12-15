"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { withScope } from "@/server/db/scope";
import { createOrganization, createOrgSchema } from "@/server/domain/organizations";
import { getSessionUser, ORG_COOKIE } from "@/server/tenancy/context";
import { formToObject, type ActionState } from "@/server/actions";
import { logger } from "@/server/observability/logger";
import { env } from "@/server/env";

export async function createOrganizationAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  const parsed = createOrgSchema.safeParse(formToObject(form));
  if (!parsed.success) {
    return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: parsed.error.flatten().fieldErrors };
  }
  let orgId: string;
  try {
    ({ id: orgId } = await withScope({ userId: user.id }, (tx) => createOrganization(tx, user.id, parsed.data)));
  } catch (e) {
    logger.error("org_create_failed", { error: e });
    return { ok: false, error: "We couldn't create the organisation. No changes were saved." };
  }
  (await cookies()).set(ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", secure: env.NODE_ENV === "production", path: "/" });
  redirect("/onboarding");
}
