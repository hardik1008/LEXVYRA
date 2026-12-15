import "server-only";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import type { Tx } from "@/server/db/client";
import { formToObject, orgAction, type ActionState } from "@/server/actions";
import type { OrgContext } from "@/server/tenancy/context";
import type { Permission } from "@/server/permissions/policy";
import type { OrgActor } from "@/server/domain/matters";

/** Standard form-backed mutation: validate, run scoped, revalidate, return a state for useActionState. */
export async function formMutation<S extends z.ZodType, T>(
  form: FormData,
  opts: { permission: Permission | null; schema: S; action: string; revalidate?: string | string[]; success?: string },
  fn: (args: { tx: Tx; actor: OrgActor; ctx: OrgContext; input: z.infer<S> }) => Promise<T>,
): Promise<ActionState<T>> {
  const r = await orgAction(opts, formToObject(form), ({ tx, ctx, input }) =>
    fn({ tx, ctx, input, actor: { userId: ctx.user.id, role: ctx.role, orgId: ctx.orgId } }),
  );
  if (!r.ok) return r;
  for (const p of [opts.revalidate ?? []].flat()) revalidatePath(p);
  return { ok: true, message: opts.success, data: r.data };
}
