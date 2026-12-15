"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSessionUser, listMyOrganizations, ORG_COOKIE } from "@/server/tenancy/context";
import { env } from "@/server/env";

export async function switchOrganizationAction(orgId: string) {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  const id = z.string().uuid().safeParse(orgId);
  // Verify active membership server-side; never trust the client-supplied id.
  const mine = await listMyOrganizations(user.id);
  if (!id.success || !mine.some((m) => m.orgId === id.data)) redirect("/home");
  (await cookies()).set(ORG_COOKIE, id.data, { httpOnly: true, sameSite: "lax", secure: env.NODE_ENV === "production", path: "/" });
  // Redirect to Home so no page from the previous organisation stays rendered.
  redirect("/home");
}
