import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Tx } from "@/server/db/client";
import { withScope } from "@/server/db/scope";
import { documentExtractions, documentPassages, documentVersions, documents } from "@/server/db/schema";
import { audit } from "@/server/audit/audit";
import { UserError } from "@/server/actions";
import { storage } from "@/server/storage";
import { logger } from "@/server/observability/logger";
import { AuthorizationError, canEditDocument } from "@/server/permissions/policy";
import { documentReadable } from "@/server/permissions/access-sql";
import { MAX_EXTRACTED_CHARS, PARSER_VERSION, parseDocument } from "@/server/documents/parse";
import { segment } from "@/server/documents/segment";
import { loadDoc, sha256 } from "./documents";
import { NotFoundError, type OrgActor } from "./matters";

const STALE_PROCESSING_MS = 10 * 60_000;
const INSERT_CHUNK = 500;

/**
 * Extracts text from one stored version and records citable passages.
 * Runs in its own transactions after the upload is AVAILABLE: a parsing
 * failure is recorded on the extraction and never affects the stored file.
 */
export async function extractVersion(a: OrgActor, documentId: string, versionId: string): Promise<{ extractionId: string; status: string }> {
  const prep = await withScope(a, async (tx) => {
    const { d, facts } = await loadDoc(tx, a, documentId);
    if (!canEditDocument(a, facts)) throw new AuthorizationError("You can view this document but not reprocess it.");
    const [v] = await tx.select().from(documentVersions)
      .where(and(eq(documentVersions.id, versionId), eq(documentVersions.documentId, d.id)));
    if (!v || v.status !== "AVAILABLE" || !v.sha256) throw new NotFoundError();
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"extract:" + v.id}))`);
    const [running] = await tx.select({ createdAt: documentExtractions.createdAt }).from(documentExtractions)
      .where(and(eq(documentExtractions.versionId, v.id), eq(documentExtractions.status, "PROCESSING")))
      .orderBy(desc(documentExtractions.createdAt)).limit(1);
    if (running && Date.now() - running.createdAt.getTime() < STALE_PROCESSING_MS) throw new UserError("This version is already being processed.");
    const [x] = await tx.insert(documentExtractions).values({
      orgId: a.orgId, documentId: d.id, versionId: v.id, parser: "pending", parserVersion: PARSER_VERSION,
      sourceSha256: v.sha256 as string, requestedBy: a.userId,
    }).returning({ id: documentExtractions.id });
    return { extractionId: x.id, storageKey: v.storageKey, mime: v.mimeType, expectedSha: v.sha256 };
  });

  const finish = (status: "FAILED" | "UNSUPPORTED", parser: string, message: string) =>
    withScope(a, async (tx) => {
      await tx.update(documentExtractions).set({ status, parser, errorMessage: message, completedAt: new Date() })
        .where(eq(documentExtractions.id, prep.extractionId));
      await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "document.extract", resourceType: "document_version", resourceId: versionId, result: "FAILURE", metadata: { status } });
      return { extractionId: prep.extractionId, status };
    });

  let parsed;
  try {
    const bytes = await storage().get(prep.storageKey);
    if (sha256(bytes) !== prep.expectedSha) return finish("FAILED", "none", "Stored bytes no longer match the recorded fingerprint. Text was not extracted.");
    parsed = await parseDocument(bytes, prep.mime);
  } catch (e) {
    logger.error("document_extract_failed", { versionId, error: e });
    const timeout = e instanceof Error && e.message === "parse_timeout";
    return finish("FAILED", "unknown", timeout ? "Text extraction timed out." : "The file could not be read. It may be damaged or password-protected.");
  }
  if (parsed.status === "UNSUPPORTED") return finish("UNSUPPORTED", parsed.parser, parsed.reason);

  const charCount = parsed.pages.reduce((n, p) => n + p.length, 0);
  if (charCount > MAX_EXTRACTED_CHARS) return finish("FAILED", parsed.parser, "The document's text exceeds the 2,000,000-character processing limit.");
  const passages = segment(parsed.pages, parsed.paged);

  return withScope(a, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"extract:" + versionId}))`);
    for (let i = 0; i < passages.length; i += INSERT_CHUNK) {
      await tx.insert(documentPassages).values(passages.slice(i, i + INSERT_CHUNK).map((p, j) => ({
        orgId: a.orgId, documentId, versionId, extractionId: prep.extractionId, ordinal: i + j + 1,
        page: p.page, kind: p.kind, clauseRef: p.clauseRef, text: p.text,
      })));
    }
    await tx.update(documentExtractions).set({ isCurrent: false })
      .where(and(eq(documentExtractions.versionId, versionId), eq(documentExtractions.isCurrent, true)));
    await tx.update(documentExtractions).set({
      status: "SUCCEEDED", parser: parsed.parser, isCurrent: true, completedAt: new Date(),
      pageCount: parsed.paged ? parsed.pages.length : null, passageCount: passages.length, charCount,
    }).where(eq(documentExtractions.id, prep.extractionId));
    await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "document.extract", resourceType: "document_version", resourceId: versionId, metadata: { passages: passages.length } });
    return { extractionId: prep.extractionId, status: "SUCCEEDED" };
  });
}

/** Extraction state and passages for a document's current version. */
export async function getDocumentEvidence(tx: Tx, a: OrgActor, documentId: string) {
  const { d, facts } = await loadDoc(tx, a, documentId);
  if (!d.currentVersionId) return { latest: null, current: null, passages: [], canReprocess: false };
  const [latest] = await tx.select().from(documentExtractions)
    .where(eq(documentExtractions.versionId, d.currentVersionId)).orderBy(desc(documentExtractions.createdAt)).limit(1);
  const [current] = await tx.select().from(documentExtractions)
    .where(and(eq(documentExtractions.versionId, d.currentVersionId), eq(documentExtractions.isCurrent, true)));
  const passages = current
    ? await tx.select({ id: documentPassages.id, ordinal: documentPassages.ordinal, page: documentPassages.page, kind: documentPassages.kind, clauseRef: documentPassages.clauseRef, text: documentPassages.text })
        .from(documentPassages).where(eq(documentPassages.extractionId, current.id)).orderBy(asc(documentPassages.ordinal))
    : [];
  const stale = latest?.status === "PROCESSING" && Date.now() - latest.createdAt.getTime() >= STALE_PROCESSING_MS;
  return {
    latest: latest ? { ...latest, stale } : null,
    current: current ?? null,
    passages,
    canReprocess: canEditDocument(a, facts) && d.status === "AVAILABLE",
  };
}

export type EvidenceHit = {
  passageId: string; documentId: string; documentTitle: string; classification: string; versionId: string;
  ordinal: number; page: number | null; clauseRef: string | null; text: string; rank: number;
};

/**
 * Permission-aware full-text search over the current version of every
 * document the actor can read. Used by search and by VYRA retrieval; the
 * caller never sees passages from documents it cannot open.
 */
export async function searchPassages(tx: Tx, a: OrgActor, q: string, opts: { limit?: number; documentIds?: string[] } = {}): Promise<EvidenceHit[]> {
  const query = q.trim().slice(0, 300);
  if (!query) return [];
  const tsq = sql`websearch_to_tsquery('simple', ${query})`;
  const rank = sql<number>`ts_rank(${documentPassages.search}, ${tsq})`;
  const conds = [
    eq(documents.orgId, a.orgId), eq(documents.status, "AVAILABLE"), documentReadable(a),
    eq(documentExtractions.isCurrent, true), sql`${documentPassages.search} @@ ${tsq}`,
  ];
  if (opts.documentIds?.length) conds.push(sql`${documents.id} in (${sql.join(opts.documentIds.map((id) => sql`${id}::uuid`), sql`, `)})`);
  const rows = await tx.select({
      passageId: documentPassages.id, documentId: documents.id, documentTitle: documents.title, classification: documents.classification,
      versionId: documentPassages.versionId, ordinal: documentPassages.ordinal, page: documentPassages.page,
      clauseRef: documentPassages.clauseRef, text: documentPassages.text, rank,
    })
    .from(documentPassages)
    .innerJoin(documentExtractions, eq(documentExtractions.id, documentPassages.extractionId))
    .innerJoin(documents, and(eq(documents.id, documentPassages.documentId), eq(documents.currentVersionId, documentPassages.versionId)))
    .where(and(...conds))
    .orderBy(desc(rank), asc(documentPassages.ordinal))
    .limit(Math.min(opts.limit ?? 20, 100));
  return rows.map((r) => ({ ...r, rank: Number(r.rank) }));
}
