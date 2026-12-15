"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formMutation } from "@/server/action-helpers";
import { formToObject, NotFoundError, UserError, type ActionState } from "@/server/actions";
import { getOrgContext } from "@/server/tenancy/context";
import { AuthorizationError } from "@/server/permissions/policy";
import { logger } from "@/server/observability/logger";
import { grantAccess, grantSchema, holdSchema, linkToMatter, revokeGrant, setArchived, setLegalHold, uploadDocument, uploadMetaSchema } from "@/server/domain/documents";

async function handleUpload(form: FormData, existingDocumentId?: string): Promise<ActionState | { ok: true; documentId: string }> {
  const ctx = await getOrgContext();
  if (!ctx) return { ok: false, error: "Your session has expired. Please sign in again." };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a file to upload.", fieldErrors: { file: ["Choose a file to upload."] } };
  const meta = uploadMetaSchema.safeParse(formToObject(form));
  if (!meta.success) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: meta.error.flatten().fieldErrors };
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const r = await uploadDocument({ userId: ctx.user.id, role: ctx.role, orgId: ctx.orgId }, { name: file.name, bytes }, meta.data, existingDocumentId);
    return { ok: true, documentId: r.documentId };
  } catch (e) {
    if (e instanceof UserError || e instanceof AuthorizationError) return { ok: false, error: e.message };
    if (e instanceof NotFoundError) return { ok: false, error: "Document not found." };
    logger.error("upload_failed", { error: e });
    return { ok: false, error: "The upload failed. Nothing was published." };
  }
}

export async function uploadAction(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await handleUpload(form);
  if (!r || !r.ok) return r;
  redirect(`/vault/${(r as { documentId: string }).documentId}`);
}

export async function newVersionAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = z.string().uuid().safeParse(form.get("documentId"));
  if (!id.success) return { ok: false, error: "Document not found." };
  const r = await handleUpload(form, id.data);
  if (!r || !r.ok) return r;
  revalidatePath(`/vault/${id.data}`);
  return { ok: true, message: "New version stored and verified." };
}

const p = (form: FormData) => `/vault/${String(form.get("documentId") ?? "")}`;
export async function grantAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "documents.read", schema: grantSchema, action: "document.grant", revalidate: p(form), success: "Access granted." }, ({ tx, actor, input }) => grantAccess(tx, actor, input));
}
export async function revokeGrantAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "documents.read", schema: z.object({ documentId: z.string().uuid(), grantId: z.string().uuid() }), action: "document.grant_revoke", revalidate: p(form) }, ({ tx, actor, input }) => revokeGrant(tx, actor, input.documentId, input.grantId));
}
export async function archiveAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "documents.read", schema: z.object({ documentId: z.string().uuid(), archived: z.enum(["1", "0"]) }), action: "document.archive", revalidate: [p(form), "/vault"] }, ({ tx, actor, input }) => setArchived(tx, actor, input.documentId, input.archived === "1"));
}
export async function holdAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "documents.hold", schema: holdSchema, action: "document.legal_hold", revalidate: p(form) }, ({ tx, actor, input }) => setLegalHold(tx, actor, input));
}
export async function linkMatterAction(_: ActionState, form: FormData) {
  return formMutation(form, { permission: "documents.read", schema: z.object({ documentId: z.string().uuid(), matterId: z.string().uuid() }), action: "document.link_matter", revalidate: p(form), success: "Linked." }, ({ tx, actor, input }) => linkToMatter(tx, actor, input.documentId, input.matterId));
}
