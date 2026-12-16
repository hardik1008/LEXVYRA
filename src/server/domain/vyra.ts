import "server-only";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/server/db/client";
import { withScope } from "@/server/db/scope";
import { aiExecutions, companyProfiles, corporateEntities, documentPassages, documents, memoryRecords } from "@/server/db/schema";
import { audit } from "@/server/audit/audit";
import { AuthorizationError, hasPermission } from "@/server/permissions/policy";
import { documentReadable, memoryReadable } from "@/server/permissions/access-sql";
import { logger } from "@/server/observability/logger";
import { configuredProvider } from "@/server/ai/registry";
import { AIProviderError, type AIProvider } from "@/server/ai/types";
import { buildPrompt, PROMPT_VERSION, rank, SYSTEM_PROMPT, tokenize, validateCitations, type ContextRecord } from "@/server/ai/vyra-core";
import { searchPassages } from "./evidence";
import { UserError } from "@/server/actions";
import { NotFoundError, type OrgActor } from "./matters";

export const VYRA_HOURLY_LIMIT = 30;
export const askSchema = z.object({ question: z.string().trim().min(5, "Ask a complete question.").max(2000) });

/** Permission-aware retrieval: only records the requesting user may read, filtered in SQL BEFORE ranking. */
export async function retrieveContext(tx: Tx, a: OrgActor, question: string): Promise<ContextRecord[]> {
  const mem = await tx.select().from(memoryRecords)
    .where(and(eq(memoryRecords.orgId, a.orgId), memoryReadable(a)))
    .limit(2000);
  const candidates: Omit<ContextRecord, "ref">[] = mem
    .filter((m) => m.status !== "SUPERSEDED")
    .map((m) => ({ id: m.id, kind: m.kind, subject: m.subjectKey, statement: m.statement, status: m.status, provenance: m.provenance, source: m.sourceReference }));
  if (hasPermission(a.role, "entities.read")) {
    const ents = await tx.select().from(corporateEntities).where(eq(corporateEntities.orgId, a.orgId)).limit(500);
    for (const e of ents) {
      candidates.push({
        id: e.id, kind: "ENTITY", subject: `${e.legalName} (corporate entity)`,
        statement: `${e.legalName} is a ${e.entityType} registered in ${e.jurisdictionCode}${e.registrationNumber ? `, registration number ${e.registrationNumber}` : ""}; status ${e.status.toLowerCase()}${e.incorporationDate ? `; incorporated ${e.incorporationDate}` : ""}.`,
        status: "USER_RECORDED", provenance: "USER_PROVIDED",
      });
    }
  }
  if (hasPermission(a.role, "company.read")) {
    const [p] = await tx.select().from(companyProfiles).where(eq(companyProfiles.orgId, a.orgId));
    if (p) {
      const parts = [
        p.legalName && `legal name ${p.legalName}`, p.tradingName && `trading name ${p.tradingName}`, p.industry && `industry ${p.industry}`,
        p.headquartersJurisdiction && `headquartered in ${p.headquartersJurisdiction}`, p.fiscalYearEndMonth && `fiscal year ends in month ${p.fiscalYearEndMonth}`,
      ].filter(Boolean);
      if (parts.length) candidates.push({ id: a.orgId, kind: "PROFILE", subject: "company profile", statement: `Company profile: ${parts.join("; ")}.`, status: "USER_RECORDED", provenance: "USER_PROVIDED" });
    }
  }
  const ranked = rank(question, candidates, 14);
  // Document evidence: full-text search over the current version of documents
  // this user may open (documentReadable is applied in SQL before ranking).
  const terms = Array.from(new Set(tokenize(question))).slice(0, 24);
  const hits = terms.length && hasPermission(a.role, "documents.read") ? await searchPassages(tx, a, terms.join(" OR "), { limit: 8 }) : [];
  const passages: Omit<ContextRecord, "ref">[] = hits.map((h) => ({
    id: h.passageId, kind: "PASSAGE",
    subject: [h.documentTitle, h.page ? `page ${h.page}` : null, h.clauseRef ? `clause ${h.clauseRef}` : null, `passage P${h.ordinal}`].filter(Boolean).join(", "),
    statement: h.text, status: "DOCUMENT_TEXT", provenance: "EXTRACTED_FROM_DOCUMENT", source: `${h.documentTitle} #P${h.ordinal}`,
  }));
  return [...ranked, ...passages].map((r, i) => ({ ...r, ref: `K${i + 1}` }));
}

/**
 * Orchestration: identity/org (caller) -> permission -> intent (single
 * supported workflow) -> permission-aware retrieval -> model (if configured)
 * -> citation validation -> persisted execution record awaiting human review.
 */
export async function askVyra(a: OrgActor, question: string, provider: AIProvider | null = configuredProvider()) {
  if (!hasPermission(a.role, "vyra.use")) throw new AuthorizationError();
  const { executionId, context } = await withScope(a, async (tx) => {
    // Per-user rate limit protects provider spend; counted from the immutable execution log.
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(aiExecutions)
      .where(and(eq(aiExecutions.orgId, a.orgId), eq(aiExecutions.userId, a.userId), gt(aiExecutions.createdAt, new Date(Date.now() - 3600_000))));
    if (n >= VYRA_HOURLY_LIMIT) throw new UserError(`You have reached the limit of ${VYRA_HOURLY_LIMIT} questions per hour. Try again later.`);
    const context = await retrieveContext(tx, a, question);
    const [e] = await tx.insert(aiExecutions).values({
      orgId: a.orgId, userId: a.userId, workflow: "company_knowledge_qa", status: provider ? "RUNNING" : "BLOCKED",
      provider: provider?.id ?? null, model: provider?.model ?? null, promptVersion: PROMPT_VERSION, question,
      contextRefs: context.map((c) => ({ type: c.kind, id: c.id, status: c.status })),
      blockedReason: provider ? null : "NO_PROVIDER_CONFIGURED",
      completedAt: provider ? null : new Date(),
    }).returning({ id: aiExecutions.id });
    await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "vyra.ask", resourceType: "ai_execution", resourceId: e.id, metadata: { contextCount: context.length, provider: provider?.id ?? "none" } });
    return { executionId: e.id, context };
  });
  if (!provider) return { executionId };

  const started = Date.now();
  try {
    const result = await provider.generate({ system: SYSTEM_PROMPT, prompt: buildPrompt(question, context), maxTokens: 4000 });
    const check = validateCitations(result.text, context);
    const citedIds = context.filter((c) => check.cited.includes(c.ref)).map((c) => `${c.ref}:${c.id}`);
    await withScope(a, (tx) => tx.update(aiExecutions).set({
      status: "AWAITING_REVIEW", answer: result.text, citedRefs: citedIds, validation: check.status, model: result.servedModel,
      inputTokens: result.inputTokens, outputTokens: result.outputTokens, latencyMs: Date.now() - started, completedAt: new Date(),
    }).where(eq(aiExecutions.id, executionId)));
  } catch (e) {
    const code = e instanceof AIProviderError ? e.code : "UNAVAILABLE";
    logger.warn("vyra_provider_error", { executionId, code });
    await withScope(a, (tx) => tx.update(aiExecutions).set({ status: "FAILED", errorCode: code, latencyMs: Date.now() - started, completedAt: new Date() }).where(eq(aiExecutions.id, executionId)));
  }
  return { executionId };
}

export async function listExecutions(tx: Tx, a: OrgActor) {
  // Users see only their own VYRA history: one user's context is never shown to another.
  return tx.select().from(aiExecutions).where(and(eq(aiExecutions.orgId, a.orgId), eq(aiExecutions.userId, a.userId))).orderBy(desc(aiExecutions.createdAt)).limit(30);
}

export async function getExecution(tx: Tx, a: OrgActor, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw new NotFoundError();
  const [e] = await tx.select().from(aiExecutions).where(and(eq(aiExecutions.id, id), eq(aiExecutions.orgId, a.orgId), eq(aiExecutions.userId, a.userId)));
  if (!e) throw new NotFoundError();
  // Re-resolve context against CURRENT permissions; records the user can no longer read are not shown.
  const ids = (e.contextRefs ?? []).map((r) => r.id);
  const readable = ids.length
    ? await tx.select({ id: memoryRecords.id, subject: memoryRecords.subjectKey, statement: memoryRecords.statement, status: memoryRecords.status, provenance: memoryRecords.provenance })
        .from(memoryRecords).where(and(eq(memoryRecords.orgId, a.orgId), inArray(memoryRecords.id, ids), memoryReadable(a)))
    : [];
  const entityIds = (e.contextRefs ?? []).filter((r) => r.type === "ENTITY").map((r) => r.id);
  const ents = entityIds.length && hasPermission(a.role, "entities.read")
    ? await tx.select({ id: corporateEntities.id, legalName: corporateEntities.legalName }).from(corporateEntities).where(and(eq(corporateEntities.orgId, a.orgId), inArray(corporateEntities.id, entityIds)))
    : [];
  const byId = new Map<string, { subject: string; statement: string | null; status: string; provenance: string | null; href: string }>();
  for (const r of readable) byId.set(r.id, { subject: r.subject, statement: r.statement, status: r.status, provenance: r.provenance, href: "/knowledge" });
  for (const x of ents) byId.set(x.id, { subject: x.legalName, statement: null, status: "USER_RECORDED", provenance: "USER_PROVIDED", href: `/entities/${x.id}` });
  const passageIds = (e.contextRefs ?? []).filter((r) => r.type === "PASSAGE").map((r) => r.id);
  const passages = passageIds.length
    ? await tx.select({ id: documentPassages.id, documentId: documents.id, title: documents.title, ordinal: documentPassages.ordinal, page: documentPassages.page, clauseRef: documentPassages.clauseRef, text: documentPassages.text })
        .from(documentPassages).innerJoin(documents, eq(documents.id, documentPassages.documentId))
        .where(and(eq(documents.orgId, a.orgId), inArray(documentPassages.id, passageIds), documentReadable(a)))
    : [];
  for (const p of passages) {
    const where = [p.page ? `p. ${p.page}` : null, p.clauseRef ? `cl. ${p.clauseRef}` : null, `P${p.ordinal}`].filter(Boolean).join(" · ");
    byId.set(p.id, { subject: `${p.title} — ${where}`, statement: p.text, status: "DOCUMENT_TEXT", provenance: "EXTRACTED_FROM_DOCUMENT", href: `/vault/${p.documentId}#P${p.ordinal}` });
  }
  if (hasPermission(a.role, "company.read")) byId.set(a.orgId, { subject: "Company profile", statement: null, status: "USER_RECORDED", provenance: "USER_PROVIDED", href: "/entities/profile" });
  return { execution: e, records: e.contextRefs.map((r, i) => ({ ref: `K${i + 1}`, ...r, record: byId.get(r.id) ?? null })) };
}

export async function markReviewed(tx: Tx, a: OrgActor, id: string) {
  if (!hasPermission(a.role, "memory.verify")) throw new AuthorizationError("Only lawyers and legal administrators can mark answers as reviewed.");
  const [e] = await tx.select().from(aiExecutions).where(and(eq(aiExecutions.id, id), eq(aiExecutions.orgId, a.orgId), eq(aiExecutions.userId, a.userId)));
  if (!e) throw new NotFoundError();
  if (e.status !== "AWAITING_REVIEW") throw new UserError("Only completed answers awaiting review can be marked reviewed.");
  await tx.update(aiExecutions).set({ status: "COMPLETED", reviewStatus: "REVIEWED", reviewedBy: a.userId, reviewedAt: new Date() }).where(eq(aiExecutions.id, e.id));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "vyra.review", resourceType: "ai_execution", resourceId: e.id });
}
