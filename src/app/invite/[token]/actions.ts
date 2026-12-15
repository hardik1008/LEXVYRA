"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { withScope } from "@/server/db/scope";
import { acceptInvitation } from "@/server/domain/organizations";
import { getSessionUser, ORG_COOKIE } from "@/server/tenancy/context";
import { UserError, type ActionState } from "@/server/actions";
import { logger } from "@/server/observability/logger";
import { env } from "@/server/env";

export async function acceptInvitationAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  const token = String(form.get("token") ?? "");
  let orgId: string;
  try {
    ({ orgId } = await withScope({ userId: user.id }, (tx) => acceptInvitation(tx, user, token)));
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    logger.error("invite_accept_failed", { error: e });
    return { ok: false, error: "We couldn't accept this invitation." };
  }
  (await cookies()).set(ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", secure: env.NODE_ENV === "production", path: "/" });
  redirect("/home");
}
