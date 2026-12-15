"use server";
import { z } from "zod";
import { formMutation } from "@/server/action-helpers";
import type { ActionState } from "@/server/actions";
import { createMemory, memorySchema, resolveConflict, resolveSchema, supersedeMemory, supersedeSchema, verifyMemory } from "@/server/domain/memory";

export async function createMemoryAction(_: ActionState, form: FormData): Promise<ActionState> {
  const s = await formMutation(form, { permission: "memory.write", schema: memorySchema, action: "memory.create", revalidate: "/knowledge" }, ({ tx, actor, input }) => createMemory(tx, actor, input));
  if (!s || !s.ok) return s;
  return {
    ok: true,
    message: s.data?.conflict
      ? "Recorded. It contradicts an existing record, so both are now disputed until someone resolves the conflict."
      : "Recorded as unverified. A colleague can verify it.",
  };
}
export async function verifyMemoryAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "memory.verify", schema: z.object({ id: z.string().uuid() }), action: "memory.verify", revalidate: "/knowledge" }, ({ tx, actor, input }) => verifyMemory(tx, actor, input.id));
}
export async function supersedeAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "memory.write", schema: supersedeSchema, action: "memory.supersede", revalidate: "/knowledge", success: "Updated. The previous statement is kept in history." }, ({ tx, actor, input }) => supersedeMemory(tx, actor, input));
}
export async function resolveAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "memory.verify", schema: resolveSchema, action: "memory.conflict_resolve", revalidate: "/knowledge", success: "Conflict resolved." }, ({ tx, actor, input }) => resolveConflict(tx, actor, input));
}
