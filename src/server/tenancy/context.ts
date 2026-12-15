import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { auth } from "@/server/auth/auth";
import { withScope } from "@/server/db/scope";
import { memberships, organizations } from "@/server/db/schema";
import type { Role } from "@/server/permissions/policy";

export const ORG_COOKIE = "lv_org";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
}

export interface OrgSummary {
  orgId: string;
  name: string;
  slug: string;
  role: Role;
}

export interface OrgContext {
  user: SessionUser;
  orgId: string;
  org: { id: string; name: string; slug: string; defaultTimezone: string; defaultLocale: string; defaultCurrency: string; onboardingCompletedAt: Date | null };
  role: Role;
  memberships: OrgSummary[];
}

/** Resolve the authenticated user for this request (memoised per request). */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const u = session.user;
  return { id: u.id, name: u.name, email: u.email, image: u.image ?? null };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  return user;
}

/** Active memberships for the user. RLS allows a user to see their own membership rows only. */
export const listMyOrganizations = cache(async (userId: string): Promise<OrgSummary[]> => {
  return withScope({ userId }, (tx) =>
    tx
      .select({ orgId: organizations.id, name: organizations.name, slug: organizations.slug, role: memberships.role })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.orgId))
      .where(and(eq(memberships.userId, userId), eq(memberships.status, "ACTIVE")))
      .orderBy(asc(organizations.name)),
  );
});

/**
 * Resolve and VALIDATE the active organisation. The org id in the cookie is
 * only a preference: it is honoured only if the user has an ACTIVE membership.
 */
export const getOrgContext = cache(async (): Promise<OrgContext | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  const mine = await listMyOrganizations(user.id);
  if (mine.length === 0) return null;
  const preferred = (await cookies()).get(ORG_COOKIE)?.value;
  const active = mine.find((m) => m.orgId === preferred) ?? mine[0];
  const org = await withScope({ userId: user.id, orgId: active.orgId }, async (tx) => {
    const [row] = await tx.select().from(organizations).where(eq(organizations.id, active.orgId));
    return row;
  });
  if (!org) return null;
  return {
    user,
    orgId: org.id,
    org: {
      id: org.id,
      name: org.name,
      slug: org.slug,
      defaultTimezone: org.defaultTimezone,
      defaultLocale: org.defaultLocale,
      defaultCurrency: org.defaultCurrency,
      onboardingCompletedAt: org.onboardingCompletedAt,
    },
    role: active.role,
    memberships: mine,
  };
});

export async function requireOrgContext(): Promise<OrgContext> {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  const ctx = await getOrgContext();
  if (!ctx) redirect("/welcome");
  return ctx;
}
