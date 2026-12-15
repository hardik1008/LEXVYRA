import "server-only";
import { notFound } from "next/navigation";
import { withScope } from "@/server/db/scope";
import type { Tx } from "@/server/db/client";
import { NotFoundError } from "@/server/actions";
import { requireOrgContext, type OrgContext } from "@/server/tenancy/context";
import { hasPermission, type Permission } from "@/server/permissions/policy";
import type { OrgActor } from "@/server/domain/matters";

export const actorOf = (ctx: OrgContext): OrgActor => ({ userId: ctx.user.id, role: ctx.role, orgId: ctx.orgId });

export type PageLoad<T> = { allowed: false; ctx: OrgContext } | { allowed: true; ctx: OrgContext; data: T };

/** Resolve org context, check the permission, and load data in an RLS-scoped transaction. */
export async function loadPage<T>(permission: Permission | null, fn: (tx: Tx, actor: OrgActor, ctx: OrgContext) => Promise<T>): Promise<PageLoad<T>> {
  const ctx = await requireOrgContext();
  if (permission && !hasPermission(ctx.role, permission)) return { allowed: false, ctx };
  try {
    const data = await withScope({ userId: ctx.user.id, orgId: ctx.orgId }, (tx) => fn(tx, actorOf(ctx), ctx));
    return { allowed: true, ctx, data };
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
}
