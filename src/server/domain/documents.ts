import "server-only";
import { createHash } from "node:crypto";
import { and, asc, desc, eq, ilike, inArray, lt, max, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/server/db/client";
import { sequential } from "@/server/db/sequential";
import { withScope } from "@/server/db/scope";
import {
  documentAccessGrants, documentVersions, documents, matterDocuments, matterParticipants, matters, memberships, user,
} from "@/server/db/schema";
import { audit } from "@/server/audit/audit";
import { UserError } from "@/server/actions";
import { env } from "@/server/env";
import { storage } from "@/server/storage";
import { logger } from "@/server/observability/logger";
import {
  AuthorizationError, CLASSIFICATIONS, canEditDocument, canEditMatter, canReadDocument, canReadMatter, canShareDocument,
  hasPermission, type DocumentAccessFacts,
} from "@/server/permissions/policy";
import { documentReadable } from "@/server/permissions/access-sql";
import { NotFoundError, type OrgActor } from "./matters";
import { sanitizeFilename, validateFile } from "./file-validation";

export const DOCUMENT_TYPES = [
  "Contract", "Amendment", "NDA", "Policy", "Board / corporate record", "Correspondence", "Court / regulatory filing",
  "Legal opinion", "Evidence", "Template", "Other",
] as const;

export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/* ------------------------------------------------------------------ access */

export async function loadDoc(tx: Tx, a: OrgActor, documentId: string) {
  if (!z.string().uuid().safeParse(documentId).success) throw new NotFoundError();
  const [d] = await tx.select().from(documents).where(and(eq(documents.id, documentId), eq(documents.orgId, a.orgId)));
  if (!d) throw new NotFoundError();
  const [g] = await tx
    .select({ access: documentAccessGrants.access, expiresAt: documentAccessGrants.expiresAt })
    .from(documentAccessGrants)
    .where(and(eq(documentAccessGrants.documentId, d.id), eq(documentAccessGrants.userId, a.userId)));
  const facts: DocumentAccessFacts = { classification: d.classification, createdBy: d.createdBy, grant: g ?? null };
  if (!canReadDocument(a, facts)) {
    await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "document.read", resourceType: "document", resourceId: d.id, result: "DENIED" });
    throw new NotFoundError();
  }
  return { d, facts };
}

export async function getDocumentDetail(tx: Tx, a: OrgActor, documentId: string) {
  const { d, facts } = await loadDoc(tx, a, documentId);
  const canShare = canShareDocument(a, facts);
  const [versions, grants, links] = await sequential([
    () => tx.select({
        id: documentVersions.id, versionNumber: documentVersions.versionNumber, status: documentVersions.status,
        originalFilename: documentVersions.originalFilename, mimeType: documentVersions.mimeType, sizeBytes: documentVersions.sizeBytes,
        sha256: documentVersions.sha256, changeNote: documentVersions.changeNote, createdAt: documentVersions.createdAt,
        lastIntegrityCheckAt: documentVersions.lastIntegrityCheckAt, uploadedBy: user.name, failureReason: documentVersions.failureReason,
      })
      .from(documentVersions).innerJoin(user, eq(user.id, documentVersions.uploadedBy))
      .where(eq(documentVersions.documentId, d.id)).orderBy(desc(documentVersions.versionNumber)),
    () => canShare
      ? tx.select({ id: documentAccessGrants.id, userId: documentAccessGrants.userId, access: documentAccessGrants.access, expiresAt: documentAccessGrants.expiresAt, name: user.name, email: user.email })
          .from(documentAccessGrants).innerJoin(user, eq(user.id, documentAccessGrants.userId))
          .where(eq(documentAccessGrants.documentId, d.id)).orderBy(asc(user.name))
      : Promise.resolve([]),
    () => tx.select({ matterId: matters.id, reference: matters.reference, title: matters.title, classification: matters.classification, createdBy: matters.createdBy })
      .from(matterDocuments).innerJoin(matters, eq(matters.id, matterDocuments.matterId))
      .where(eq(matterDocuments.documentId, d.id)),]);
  // Only reveal linked matters the actor may read.
  const visibleLinks: typeof links = [];
  for (const l of links) {
    const [p] = await tx.select({ role: matterParticipants.role, accessExpiresAt: matterParticipants.accessExpiresAt })
      .from(matterParticipants).where(and(eq(matterParticipants.matterId, l.matterId), eq(matterParticipants.userId, a.userId)));
    if (canReadMatter(a, { classification: l.classification, createdBy: l.createdBy, participation: p ?? null })) visibleLinks.push(l);
  }
  const [creator] = await tx.select({ name: user.name }).from(user).where(eq(user.id, d.createdBy));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "document.view", resourceType: "document", resourceId: d.id });
  return {
    document: d,
    creatorName: creator?.name ?? "Unknown",
    versions,
    grants,
    links: visibleLinks.map(({ matterId, reference, title }) => ({ matterId, reference, title })),
    canEdit: canEditDocument(a, facts),
    canShare,
    canHold: hasPermission(a.role, "documents.hold"),
    canArchive: d.createdBy === a.userId || a.role === "LEGAL_ADMIN",
  };
}

export async function listDocuments(tx: Tx, a: OrgActor, f: { q?: string; status?: "AVAILABLE" | "ARCHIVED"; type?: string } = {}) {
  const conds = [eq(documents.orgId, a.orgId), documentReadable(a), sql`${documents.currentVersionId} is not null`, eq(documents.status, f.status ?? "AVAILABLE")];
  if (f.q) conds.push(ilike(documents.title, `%${f.q.replace(/[%_\\]/g, (c) => "\\" + c)}%`));
  if (f.type && (DOCUMENT_TYPES as readonly string[]).includes(f.type)) conds.push(eq(documents.documentType, f.type));
  return tx
    .select({
      id: documents.id, title: documents.title, documentType: documents.documentType, classification: documents.classification,
      legalHold: documents.legalHold, updatedAt: documents.updatedAt, versionNumber: documentVersions.versionNumber,
      sizeBytes: documentVersions.sizeBytes, filename: documentVersions.originalFilename,
    })
    .from(documents)
    .innerJoin(documentVersions, eq(documentVersions.id, documents.currentVersionId))
    .where(and(...conds))
    .orderBy(desc(documents.updatedAt))
    .limit(300);
}

/* ------------------------------------------------------------------ upload */

export const uploadMetaSchema = z.object({
  title: z.string().trim().max(200).optional().transform((v) => v || null),
  documentType: z.enum(DOCUMENT_TYPES),
  classification: z.enum(CLASSIFICATIONS).default("RESTRICTED"),
  matterId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  grantMatterParticipants: z.enum(["on", ""]).optional().transform((v) => v === "on"),
  changeNote: z.string().trim().max(500).optional().transform((v) => v || null),
});

/**
 * Upload lifecycle: VALIDATING (in memory) -> STAGING (row committed, bytes
 * written to staging) -> INTEGRITY_CHECK (re-read + hash) -> AVAILABLE
 * (promoted + metadata committed). Binary storage and DB cannot share a
 * transaction, so each step is durable and recoverable; see reconcileUploads.
 */
export async function uploadDocument(
  a: OrgActor,
  file: { name: string; bytes: Uint8Array },
  meta: z.infer<typeof uploadMetaSchema>,
  existingDocumentId?: string,
): Promise<{ documentId: string; versionId: string }> {
  if (!hasPermission(a.role, "documents.upload")) throw new AuthorizationError();
  const filename = sanitizeFilename(file.name);
  const v = validateFile(filename, file.bytes, env.MAX_UPLOAD_BYTES);
  if (!v.ok) {
    await withScope(a, (tx) => audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "document.upload", resourceType: "document", result: "DENIED", metadata: { reason: "validation" } }));
    throw new UserError(v.reason);
  }
  const hash = sha256(file.bytes);
  const store = storage();

  // Step 1: durable intent (STAGING) in its own transaction.
  const { documentId, versionId, storageKey } = await withScope(a, async (tx) => {
    let docId = existingDocumentId;
    if (docId) {
      const { d, facts } = await loadDoc(tx, a, docId);
      if (!canEditDocument(a, facts)) throw new AuthorizationError("You can view this document but not add versions.");
      if (d.status !== "AVAILABLE") throw new UserError("Restore this document before adding a new version.");
    } else {
      if (meta.matterId) {
        const [m] = await tx.select().from(matters).where(and(eq(matters.id, meta.matterId), eq(matters.orgId, a.orgId)));
        if (!m) throw new UserError("Matter not found.");
        const [p] = await tx.select({ role: matterParticipants.role, accessExpiresAt: matterParticipants.accessExpiresAt })
          .from(matterParticipants).where(and(eq(matterParticipants.matterId, m.id), eq(matterParticipants.userId, a.userId)));
        const facts = { classification: m.classification, createdBy: m.createdBy, participation: p ?? null };
        if (!canEditMatter(a, facts)) throw new AuthorizationError("You cannot add documents to this matter.");
      }
      const [d] = await tx.insert(documents).values({
        orgId: a.orgId,
        title: meta.title ?? filename.replace(/\.[^.]+$/, ""),
        documentType: meta.documentType,
        classification: meta.classification,
        createdBy: a.userId,
      }).returning({ id: documents.id });
      docId = d.id;
    }
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"docver:" + docId}))`);
    const [{ n }] = await tx.select({ n: max(documentVersions.versionNumber) }).from(documentVersions).where(eq(documentVersions.documentId, docId));
    const id = crypto.randomUUID();
    const key = `${a.orgId}/${docId}/${id}`;
    await tx.insert(documentVersions).values({
      id, orgId: a.orgId, documentId: docId, versionNumber: (n ?? 0) + 1, status: "STAGING",
      storageKey: key, storageProvider: store.id, originalFilename: filename, mimeType: v.mime,
      sizeBytes: file.bytes.byteLength, sha256: hash, changeNote: meta.changeNote, uploadedBy: a.userId,
    });
    return { documentId: docId, versionId: id, storageKey: key };
  });

  // Step 2: write bytes to staging, re-read and verify hash, promote.
  try {
    await store.putStaged(storageKey, file.bytes);
    await withScope(a, (tx) => tx.update(documentVersions).set({ status: "INTEGRITY_CHECK" }).where(eq(documentVersions.id, versionId)));
    await store.promote(storageKey);
    const roundTrip = sha256(await store.get(storageKey));
    if (roundTrip !== hash) throw new Error("integrity_mismatch");
  } catch (e) {
    logger.error("upload_storage_failed", { versionId, error: e });
    await store.discardStaged(storageKey).catch(() => undefined);
    await withScope(a, async (tx) => {
      await tx.update(documentVersions)
        .set({ status: e instanceof Error && e.message === "integrity_mismatch" ? "INTEGRITY_FAILED" : "UPLOAD_FAILED", failureReason: "Storage write or verification failed" })
        .where(eq(documentVersions.id, versionId));
      await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "document.upload", resourceType: "document_version", resourceId: versionId, result: "FAILURE" });
    });
    throw new UserError("The file could not be stored safely. Nothing was published; please try again.");
  }

  // Step 3: metadata commit.
  await withScope(a, async (tx) => {
    const now = new Date();
    await tx.update(documentVersions).set({ status: "METADATA_COMMIT" }).where(eq(documentVersions.id, versionId));
    await tx.update(documentVersions).set({ status: "AVAILABLE", availableAt: now, lastIntegrityCheckAt: now }).where(eq(documentVersions.id, versionId));
    await tx.update(documents).set({ currentVersionId: versionId, updatedAt: now }).where(eq(documents.id, documentId));
    if (!existingDocumentId && meta.matterId) {
      await tx.insert(matterDocuments).values({ orgId: a.orgId, matterId: meta.matterId, documentId, linkedBy: a.userId }).onConflictDoNothing();
      if (meta.grantMatterParticipants) {
        const ps = await tx.select({ userId: matterParticipants.userId }).from(matterParticipants)
          .where(and(eq(matterParticipants.matterId, meta.matterId), sql`(${matterParticipants.accessExpiresAt} is null or ${matterParticipants.accessExpiresAt} > now())`));
        for (const p of ps.filter((p) => p.userId !== a.userId)) {
          await tx.insert(documentAccessGrants).values({ orgId: a.orgId, documentId, userId: p.userId, access: "READ", grantedBy: a.userId }).onConflictDoNothing();
        }
      }
    }
    await audit(tx, {
      orgId: a.orgId, actorUserId: a.userId, action: existingDocumentId ? "document.version_add" : "document.upload",
      resourceType: "document", resourceId: documentId, metadata: { versionId, sizeBytes: file.bytes.byteLength, mime: v.mime },
    });
  });
  return { documentId, versionId };
}

/**
 * Recovery for uploads interrupted between steps. A version left in STAGING /
 * INTEGRITY_CHECK / METADATA_COMMIT for >10 minutes is completed if its object
 * exists with the expected hash, otherwise marked RECOVERY_REQUIRED.
 */
export async function reconcileUploads(a: OrgActor) {
  const stale = await withScope(a, (tx) =>
    tx.select().from(documentVersions).where(and(
      eq(documentVersions.orgId, a.orgId), eq(documentVersions.uploadedBy, a.userId),
      inArray(documentVersions.status, ["STAGING", "INTEGRITY_CHECK", "METADATA_COMMIT"]),
      lt(documentVersions.createdAt, new Date(Date.now() - 10 * 60_000)),
    )).limit(20),
  );
  const store = storage();
  for (const v of stale) {
    let ok = false;
    try {
      if (!(await store.exists(v.storageKey)) && (await store.stagedExists(v.storageKey))) await store.promote(v.storageKey);
      ok = (await store.exists(v.storageKey)) && sha256(await store.get(v.storageKey)) === v.sha256;
    } catch {
      ok = false;
    }
    await withScope(a, async (tx) => {
      if (ok) {
        await tx.update(documentVersions).set({ status: "AVAILABLE", availableAt: new Date(), lastIntegrityCheckAt: new Date() }).where(eq(documentVersions.id, v.id));
        await tx.update(documents).set({ currentVersionId: v.id, updatedAt: new Date() })
          .where(and(eq(documents.id, v.documentId), sql`(${documents.currentVersionId} is null or ${documents.currentVersionId} in (select id from document_versions where document_id = ${v.documentId} and version_number < ${v.versionNumber}))`));
      } else {
        await tx.update(documentVersions).set({ status: "RECOVERY_REQUIRED", failureReason: "Upload was interrupted; the file must be uploaded again" }).where(eq(documentVersions.id, v.id));
      }
      await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "document.upload_reconcile", resourceType: "document_version", resourceId: v.id, result: ok ? "SUCCESS" : "FAILURE" });
    });
  }
  return stale.length;
}

export async function listMyIncompleteUploads(tx: Tx, a: OrgActor) {
  return tx.select({
      id: documentVersions.id, documentId: documentVersions.documentId, filename: documentVersions.originalFilename,
      status: documentVersions.status, createdAt: documentVersions.createdAt,
    })
    .from(documentVersions)
    .where(and(eq(documentVersions.orgId, a.orgId), eq(documentVersions.uploadedBy, a.userId),
      inArray(documentVersions.status, ["UPLOAD_FAILED", "INTEGRITY_FAILED", "RECOVERY_REQUIRED", "STAGING", "INTEGRITY_CHECK"])))
    .orderBy(desc(documentVersions.createdAt)).limit(20);
}

/* ---------------------------------------------------------------- download */

export async function readVersionForDownload(a: OrgActor, documentId: string, versionId: string) {
  const v = await withScope(a, async (tx) => {
    await loadDoc(tx, a, documentId);
    const [v] = await tx.select().from(documentVersions).where(and(eq(documentVersions.id, versionId), eq(documentVersions.documentId, documentId)));
    if (!v || v.status !== "AVAILABLE") throw new NotFoundError();
    return v;
  });
  const bytes = await storage().get(v.storageKey);
  const ok = sha256(bytes) === v.sha256;
  await withScope(a, async (tx) => {
    if (ok) await tx.update(documentVersions).set({ lastIntegrityCheckAt: new Date() }).where(eq(documentVersions.id, v.id));
    else await tx.update(documentVersions).set({ status: "INTEGRITY_FAILED", failureReason: "Stored bytes no longer match the recorded SHA-256" }).where(eq(documentVersions.id, v.id));
    await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "document.download", resourceType: "document_version", resourceId: v.id, result: ok ? "SUCCESS" : "FAILURE" });
  });
  if (!ok) throw new UserError("Integrity check failed. The stored file does not match its recorded fingerprint and has been flagged.");
  return { bytes, filename: v.originalFilename, mime: v.mimeType };
}

/* ------------------------------------------------------------- governance */

export const grantSchema = z.object({
  documentId: z.string().uuid(),
  userId: z.string().min(1),
  access: z.enum(["READ", "EDIT"]),
  expiresAt: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")]).optional().transform((v) => v || null),
});

export async function grantAccess(tx: Tx, a: OrgActor, input: z.infer<typeof grantSchema>) {
  const { d, facts } = await loadDoc(tx, a, input.documentId);
  if (!canShareDocument(a, facts)) throw new AuthorizationError("Only the document owner or a legal admin can share it.");
  const [m] = await tx.select({ role: memberships.role }).from(memberships)
    .where(and(eq(memberships.orgId, a.orgId), eq(memberships.userId, input.userId), eq(memberships.status, "ACTIVE")));
  if (!m) throw new UserError("That person is not an active member.");
  if (input.userId === d.createdBy) throw new UserError("The document owner already has access.");
  const expiresAt = input.expiresAt ? new Date(`${input.expiresAt}T23:59:59Z`) : null;
  if (expiresAt && expiresAt.getTime() < Date.now()) throw new UserError("Expiry must be in the future.");
  if (m.role === "EXTERNAL_COUNSEL" && !expiresAt) throw new UserError("External counsel access must have an expiry date.");
  await tx.insert(documentAccessGrants)
    .values({ orgId: a.orgId, documentId: d.id, userId: input.userId, access: input.access, expiresAt, grantedBy: a.userId })
    .onConflictDoUpdate({ target: [documentAccessGrants.documentId, documentAccessGrants.userId], set: { access: input.access, expiresAt, grantedBy: a.userId } });
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "document.grant", resourceType: "document", resourceId: d.id, metadata: { access: input.access, external: m.role === "EXTERNAL_COUNSEL" } });
}

export async function revokeGrant(tx: Tx, a: OrgActor, documentId: string, grantId: string) {
  const { d, facts } = await loadDoc(tx, a, documentId);
  if (!canShareDocument(a, facts)) throw new AuthorizationError();
  await tx.delete(documentAccessGrants).where(and(eq(documentAccessGrants.id, grantId), eq(documentAccessGrants.documentId, d.id)));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "document.grant_revoke", resourceType: "document", resourceId: d.id });
}

export async function setArchived(tx: Tx, a: OrgActor, documentId: string, archived: boolean) {
  const { d } = await loadDoc(tx, a, documentId);
  if (!(d.createdBy === a.userId || a.role === "LEGAL_ADMIN")) throw new AuthorizationError("Only the owner or a legal admin can archive.");
  await tx.update(documents).set({ status: archived ? "ARCHIVED" : "AVAILABLE", archivedAt: archived ? new Date() : null, updatedAt: new Date() }).where(eq(documents.id, d.id));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: archived ? "document.archive" : "document.restore", resourceType: "document", resourceId: d.id });
}

export const holdSchema = z.object({
  documentId: z.string().uuid(),
  hold: z.enum(["on", "off"]),
  reason: z.string().trim().max(500).optional().transform((v) => v || null),
});

export async function setLegalHold(tx: Tx, a: OrgActor, input: z.infer<typeof holdSchema>) {
  if (!hasPermission(a.role, "documents.hold")) throw new AuthorizationError();
  const { d } = await loadDoc(tx, a, input.documentId);
  const on = input.hold === "on";
  if (on && !input.reason) throw new UserError("Record the reason for the legal hold.");
  await tx.update(documents).set({
    legalHold: on, legalHoldReason: on ? input.reason : null, legalHoldSetBy: on ? a.userId : null, legalHoldSetAt: on ? new Date() : null, updatedAt: new Date(),
  }).where(eq(documents.id, d.id));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: on ? "document.legal_hold_set" : "document.legal_hold_release", resourceType: "document", resourceId: d.id });
}

export async function linkToMatter(tx: Tx, a: OrgActor, documentId: string, matterId: string) {
  await loadDoc(tx, a, documentId);
  const [m] = await tx.select().from(matters).where(and(eq(matters.id, matterId), eq(matters.orgId, a.orgId)));
  if (!m) throw new UserError("Matter not found.");
  const [p] = await tx.select({ role: matterParticipants.role, accessExpiresAt: matterParticipants.accessExpiresAt })
    .from(matterParticipants).where(and(eq(matterParticipants.matterId, m.id), eq(matterParticipants.userId, a.userId)));
  if (!canEditMatter(a, { classification: m.classification, createdBy: m.createdBy, participation: p ?? null }))
    throw new AuthorizationError("You cannot add documents to this matter.");
  await tx.insert(matterDocuments).values({ orgId: a.orgId, matterId, documentId, linkedBy: a.userId }).onConflictDoNothing();
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "document.link_matter", resourceType: "document", resourceId: documentId, metadata: { matterId } });
}

export async function shareCandidates(tx: Tx, a: OrgActor) {
  return tx.select({ userId: memberships.userId, name: user.name, email: user.email, role: memberships.role })
    .from(memberships).innerJoin(user, eq(user.id, memberships.userId))
    .where(and(eq(memberships.orgId, a.orgId), eq(memberships.status, "ACTIVE")))
    .orderBy(asc(user.name));
}
