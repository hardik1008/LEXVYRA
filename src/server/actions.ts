import "server-only";
import { z } from "zod";
import { withScope } from "@/server/db/scope";
import type { Tx } from "@/server/db/client";
import { audit } from "@/server/audit/audit";
import { logger } from "@/server/observability/logger";
import { getOrgContext, type OrgContext } from "@/server/tenancy/context";
import { AuthorizationError, hasPermission, type Permission } from "@/server/permissions/policy";

export type ActionState<T = unknown> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> }
  | null;

/** A user-facing validation/business-rule failure whose message is safe to show. */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}

/** A resource that does not exist OR that the actor may not see (deliberately indistinguishable). */
export class NotFoundError extends Error {
  constructor() {
    super("Not found");
    this.name = "NotFoundError";
  }
}

export function formToObject(form: FormData): Record<string, string> {
  const o: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string" && !k.startsWith("$ACTION")) o[k] = v;
  return o;
}

/**
 * Wrapper for organisation-scoped mutations:
 *  1. resolve + validate session and membership (never trusts a client org id)
 *  2. check the RBAC permission
 *  3. validate input with zod
 *  4. run inside a transaction with RLS scope set
 *  5. map errors to safe messages and audit denials
 */
export async function orgAction<S extends z.ZodType, T>(
  opts: { permission: Permission | null; schema: S; action: string },
  input: unknown,
  fn: (args: { tx: Tx; ctx: OrgContext; input: z.infer<S> }) => Promise<T>,
): Promise<{ ok: true; data: T } | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> }> {
  const ctx = await getOrgContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };

  if (opts.permission && !hasPermission(ctx.role, opts.permission)) {
    await withScope({ userId: ctx.user.id, orgId: ctx.orgId }, (tx) =>
      audit(tx, { orgId: ctx.orgId, actorUserId: ctx.user.id, action: opts.action, resourceType: "permission", result: "DENIED", metadata: { permission: opts.permission } }),
    );
    return { ok: false, error: "You do not have permission to do this." };
  }
  const parsed = opts.schema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "_");
      (fieldErrors[key] ??= []).push(issue.message);
    }
    return { ok: false, error: "Please correct the highlighted fields.", fieldErrors };
  }
  try {
    const data = await withScope({ userId: ctx.user.id, orgId: ctx.orgId }, (tx) => fn({ tx, ctx, input: parsed.data }));
    return { ok: true, data };
  } catch (e) {
    return mapActionError(ctx, opts.action, e);
  }
}

/** Map a thrown error to a safe, user-facing failure state. Unknown errors are logged, never shown. */
export async function mapActionError(ctx: OrgContext, action: string, e: unknown): Promise<{ ok: false; error: string }> {
  if (e instanceof AuthorizationError) {
    await withScope({ userId: ctx.user.id, orgId: ctx.orgId }, (tx) =>
      audit(tx, { orgId: ctx.orgId, actorUserId: ctx.user.id, action, resourceType: "resource", result: "DENIED" }),
    );
    return { ok: false, error: e.message };
  }
  if (e instanceof UserError) return { ok: false, error: e.message };
  if (e instanceof NotFoundError) return { ok: false, error: "That item no longer exists or you no longer have access to it." };
  logger.error("action_failed", { action, orgId: ctx.orgId, error: e });
  return { ok: false, error: "Something went wrong. No changes were saved." };
}
