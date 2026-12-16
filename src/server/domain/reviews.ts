import "server-only";
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/server/db/client";
import { withScope } from "@/server/db/scope";
import {
  contractReviewFindings, contractReviews, documentExtractions, documentPassages, playbookPositions, playbookVersions, playbooks, user,
} from "@/server/db/schema";
import { audit } from "@/server/audit/audit";
import { UserError } from "@/server/actions";
import { logger } from "@/server/observability/logger";
import { AuthorizationError, hasPermission } from "@/server/permissions/policy";
import { configuredProvider } from "@/server/ai/registry";
import { AIProviderError, type AIProvider } from "@/server/ai/types";
import {
  buildReviewPrompt, MAX_REVIEW_CHARS, parseReviewOutput, REVIEW_PROMPT_VERSION, REVIEW_SYSTEM_PROMPT, ReviewOutputError,
  type ReviewPassage, type ReviewPosition,
} from "@/server/ai/review-core";
import { loadDoc } from "./documents";
import { NotFoundError, type OrgActor } from "./matters";

export const REVIEWS_HOURLY_LIMIT = 10;
export const STALE_REVIEW_MS = 20 * 60_000;

const uuid = z.string().uuid();
export const startReviewSchema = z.object({ documentId: uuid, playbookId: uuid });

async function activePositions(tx: Tx, a: OrgActor, playbookVersionId: string): Promise<ReviewPosition[]> {
  const rows = await tx.select().from(playbookPositions)
    .where(and(eq(playbookPositions.orgId, a.orgId), eq(playbookPositions.versionId, playbookVersionId)))
    .orderBy(asc(playbookPositions.sortOrder), asc(playbookPositions.clauseType));
  return rows.map((p, i) => ({
    ref: `S${i + 1}`, id: p.id, clauseType: p.clauseType, preferred: p.preferredPosition,
    fallback: p.fallbackPosition, walkAway: p.walkAwayPosition, guidance: p.guidance,
  }));
}

async function passagesOf(tx: Tx, extractionId: string): Promise<ReviewPassage[]> {
  return tx.select({ ordinal: documentPassages.ordinal, page: documentPassages.page, clauseRef: documentPassages.clauseRef, text: documentPassages.text })
    .from(documentPassages).where(eq(documentPassages.extractionId, extractionId)).orderBy(asc(documentPassages.ordinal));
}

/**
 * Records a review request. Returns a runner when a provider is configured;
 * without one the review is recorded as BLOCKED and no model is called.
 */
export async function startReview(a: OrgActor, input: z.infer<typeof startReviewSchema>, provider: AIProvider | null = configuredProvider()) {
  if (!hasPermission(a.role, "reviews.run")) throw new AuthorizationError();
  const reviewId = await withScope(a, async (tx) => {
    const { d } = await loadDoc(tx, a, input.documentId);
    if (!d.currentVersionId || d.status !== "AVAILABLE") throw new UserError("This document has no available version to review.");
    const [x] = await tx.select().from(documentExtractions)
      .where(and(eq(documentExtractions.versionId, d.currentVersionId), eq(documentExtractions.isCurrent, true)));
    if (!x) throw new UserError("Extract the document's text before reviewing it.");
    if ((x.charCount ?? 0) > MAX_REVIEW_CHARS) throw new UserError("This document is too long to review in one pass (limit 400,000 characters).");
    if (!x.passageCount) throw new UserError("No text was found in this document.");
    const [pb] = await tx.select({ id: playbooks.id, versionId: playbookVersions.id }).from(playbooks)
      .innerJoin(playbookVersions, and(eq(playbookVersions.playbookId, playbooks.id), eq(playbookVersions.status, "ACTIVE")))
      .where(and(eq(playbooks.id, input.playbookId), eq(playbooks.orgId, a.orgId), sql`${playbooks.archivedAt} is null`));
    if (!pb) throw new UserError("Choose a playbook with an active version.");
    if ((await activePositions(tx, a, pb.versionId)).length === 0) throw new UserError("The playbook's active version has no positions.");
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(contractReviews)
      .where(and(eq(contractReviews.orgId, a.orgId), eq(contractReviews.requestedBy, a.userId), gt(contractReviews.createdAt, new Date(Date.now() - 3600_000))));
    if (n >= REVIEWS_HOURLY_LIMIT) throw new UserError(`You have reached the limit of ${REVIEWS_HOURLY_LIMIT} reviews per hour. Try again later.`);
    const [r] = await tx.insert(contractReviews).values({
      orgId: a.orgId, documentId: d.id, versionId: d.currentVersionId, extractionId: x.id, playbookVersionId: pb.versionId,
      status: provider ? "RUNNING" : "BLOCKED", blockedReason: provider ? null : "NO_PROVIDER_CONFIGURED",
      provider: provider?.id ?? null, model: provider?.model ?? null, promptVersion: REVIEW_PROMPT_VERSION,
      requestedBy: a.userId, completedAt: provider ? null : new Date(),
    }).returning({ id: contractReviews.id });
    await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "review.start", resourceType: "contract_review", resourceId: r.id, metadata: { documentId: d.id, provider: provider?.id ?? "none" } });
    return r.id;
  });
  return { reviewId, run: provider ? () => runReview(a, reviewId, provider) : null };
}

/** Calls the model, validates its output and stores findings awaiting a lawyer's decision. */
export async function runReview(a: OrgActor, reviewId: string, provider: AIProvider) {
  const started = Date.now();
  const fail = (code: string) => withScope(a, async (tx) => {
    await tx.update(contractReviews).set({ status: "FAILED", errorCode: code, latencyMs: Date.now() - started, completedAt: new Date() }).where(eq(contractReviews.id, reviewId));
    await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "review.run", resourceType: "contract_review", resourceId: reviewId, result: "FAILURE", metadata: { code } });
  });
  try {
    const input = await withScope(a, async (tx) => {
      const [r] = await tx.select().from(contractReviews).where(and(eq(contractReviews.id, reviewId), eq(contractReviews.orgId, a.orgId)));
      if (!r || r.status !== "RUNNING") throw new NotFoundError();
      await loadDoc(tx, a, r.documentId); // permissions may have changed since the request
      const [pb] = await tx.select({ contractType: playbooks.contractType }).from(playbookVersions)
        .innerJoin(playbooks, eq(playbooks.id, playbookVersions.playbookId)).where(eq(playbookVersions.id, r.playbookVersionId));
      return { positions: await activePositions(tx, a, r.playbookVersionId), passages: await passagesOf(tx, r.extractionId), contractType: pb.contractType };
    });
    const result = await provider.generate({
      system: REVIEW_SYSTEM_PROMPT, prompt: buildReviewPrompt(input.positions, input.passages, input.contractType),
      maxTokens: 16_000, timeoutMs: 600_000,
    });
    const parsed = parseReviewOutput(result.text, input.positions, new Set(input.passages.map((p) => p.ordinal)));
    await withScope(a, async (tx) => {
      if (parsed.findings.length) {
        await tx.insert(contractReviewFindings).values(parsed.findings.map((f, i) => ({
          orgId: a.orgId, reviewId, positionId: f.positionId, clauseType: f.clauseType, assessment: f.assessment,
          explanation: f.warnings.length ? `${f.explanation}\n\nNote from LEXVYRA: ${f.warnings.join(" ")}` : f.explanation,
          evidence: f.evidence, suggestedLanguage: f.suggestedLanguage, sortOrder: i,
        })));
      }
      await tx.update(contractReviews).set({
        status: "AWAITING_REVIEW", summary: parsed.summary || null, model: result.servedModel, inputTokens: result.inputTokens,
        outputTokens: result.outputTokens, latencyMs: Date.now() - started, completedAt: new Date(),
      }).where(eq(contractReviews.id, reviewId));
      await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "review.run", resourceType: "contract_review", resourceId: reviewId, metadata: { findings: parsed.findings.length } });
    });
  } catch (e) {
    const code = e instanceof AIProviderError ? e.code : e instanceof ReviewOutputError ? "INVALID_OUTPUT" : e instanceof NotFoundError ? "ACCESS_CHANGED" : "UNAVAILABLE";
    logger.warn("review_failed", { reviewId, code, error: e instanceof AIProviderError || e instanceof ReviewOutputError ? undefined : e });
    await fail(code).catch((err) => logger.error("review_fail_record_failed", { reviewId, error: err }));
  }
}

export async function listDocumentReviews(tx: Tx, a: OrgActor, documentId: string) {
  const { d } = await loadDoc(tx, a, documentId);
  const rows = await tx.select({
      id: contractReviews.id, status: contractReviews.status, createdAt: contractReviews.createdAt, versionId: contractReviews.versionId,
      playbookName: playbooks.name, playbookVersion: playbookVersions.versionNumber, requestedBy: user.name,
      pending: sql<number>`(select count(*)::int from contract_review_findings f where f.review_id = contract_reviews.id and f.decision = 'PENDING')`,
      findings: sql<number>`(select count(*)::int from contract_review_findings f where f.review_id = contract_reviews.id)`,
    })
    .from(contractReviews)
    .innerJoin(playbookVersions, eq(playbookVersions.id, contractReviews.playbookVersionId))
    .innerJoin(playbooks, eq(playbooks.id, playbookVersions.playbookId))
    .innerJoin(user, eq(user.id, contractReviews.requestedBy))
    .where(eq(contractReviews.documentId, d.id)).orderBy(desc(contractReviews.createdAt)).limit(50);
  return rows.map((r) => ({ ...r, stale: r.status === "RUNNING" && Date.now() - r.createdAt.getTime() > STALE_REVIEW_MS }));
}

export async function reviewablePlaybooks(tx: Tx, a: OrgActor) {
  if (!hasPermission(a.role, "playbooks.read")) return [];
  return tx.select({ id: playbooks.id, name: playbooks.name, contractType: playbooks.contractType, version: playbookVersions.versionNumber })
    .from(playbooks).innerJoin(playbookVersions, and(eq(playbookVersions.playbookId, playbooks.id), eq(playbookVersions.status, "ACTIVE")))
    .where(and(eq(playbooks.orgId, a.orgId), sql`${playbooks.archivedAt} is null`)).orderBy(asc(playbooks.name));
}

export async function getReview(tx: Tx, a: OrgActor, reviewId: string) {
  if (!uuid.safeParse(reviewId).success) throw new NotFoundError();
  const [r] = await tx.select().from(contractReviews).where(and(eq(contractReviews.id, reviewId), eq(contractReviews.orgId, a.orgId)));
  if (!r) throw new NotFoundError();
  const { d } = await loadDoc(tx, a, r.documentId); // access follows the document, re-checked on every read
  const [pb] = await tx.select({ name: playbooks.name, id: playbooks.id, version: playbookVersions.versionNumber }).from(playbookVersions)
    .innerJoin(playbooks, eq(playbooks.id, playbookVersions.playbookId)).where(eq(playbookVersions.id, r.playbookVersionId));
  const findings = await tx.select({
      f: contractReviewFindings,
      preferred: playbookPositions.preferredPosition, fallback: playbookPositions.fallbackPosition, walkAway: playbookPositions.walkAwayPosition,
      decidedByName: sql<string | null>`(select name from "user" u where u.id = contract_review_findings.decided_by)`,
    })
    .from(contractReviewFindings).innerJoin(playbookPositions, eq(playbookPositions.id, contractReviewFindings.positionId))
    .where(eq(contractReviewFindings.reviewId, r.id)).orderBy(asc(contractReviewFindings.sortOrder));
  const ordinals = Array.from(new Set(findings.flatMap((x) => x.f.evidence)));
  const passages = ordinals.length
    ? await tx.select({ ordinal: documentPassages.ordinal, page: documentPassages.page, clauseRef: documentPassages.clauseRef, text: documentPassages.text })
        .from(documentPassages).where(and(eq(documentPassages.extractionId, r.extractionId), inArray(documentPassages.ordinal, ordinals)))
    : [];
  const byOrdinal = new Map(passages.map((p) => [p.ordinal, p]));
  const names = await tx.select({ id: user.id, name: user.name }).from(user)
    .where(inArray(user.id, [r.requestedBy, ...(r.signedOffBy ? [r.signedOffBy] : [])]));
  const nameOf = (id: string | null) => names.find((n) => n.id === id)?.name ?? null;
  return {
    review: { ...r, stale: r.status === "RUNNING" && Date.now() - r.createdAt.getTime() > STALE_REVIEW_MS },
    document: { id: d.id, title: d.title, isCurrentVersion: d.currentVersionId === r.versionId },
    playbook: pb,
    requestedByName: nameOf(r.requestedBy),
    signedOffByName: nameOf(r.signedOffBy),
    findings: findings.map((x) => ({
      ...x.f, preferred: x.preferred, fallback: x.fallback, walkAway: x.walkAway, decidedByName: x.decidedByName,
      passages: x.f.evidence.map((n) => byOrdinal.get(n)).filter((p) => p !== undefined),
    })),
    canDecide: hasPermission(a.role, "reviews.decide") && r.status === "AWAITING_REVIEW",
  };
}

export const decisionSchema = z.object({
  reviewId: uuid, findingId: uuid, decision: z.enum(["ACCEPTED", "REJECTED", "PENDING"]),
  note: z.string().trim().max(2000).optional().transform((v) => v || null),
});

export async function decideFinding(tx: Tx, a: OrgActor, input: z.infer<typeof decisionSchema>) {
  if (!hasPermission(a.role, "reviews.decide")) throw new AuthorizationError("Only lawyers and legal administrators can decide findings.");
  const { review } = await getReview(tx, a, input.reviewId);
  if (review.status !== "AWAITING_REVIEW") throw new UserError("This review is not open for decisions.");
  const done = input.decision !== "PENDING";
  const res = await tx.update(contractReviewFindings).set({
    decision: input.decision, decisionNote: input.note, decidedBy: done ? a.userId : null, decidedAt: done ? new Date() : null,
  }).where(and(eq(contractReviewFindings.id, input.findingId), eq(contractReviewFindings.reviewId, review.id))).returning({ id: contractReviewFindings.id });
  if (!res.length) throw new NotFoundError();
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "review.finding_decide", resourceType: "contract_review_finding", resourceId: input.findingId, metadata: { decision: input.decision } });
}

export async function signOffReview(tx: Tx, a: OrgActor, reviewId: string) {
  if (!hasPermission(a.role, "reviews.decide")) throw new AuthorizationError("Only lawyers and legal administrators can sign off reviews.");
  const { review, findings } = await getReview(tx, a, reviewId);
  if (review.status !== "AWAITING_REVIEW") throw new UserError("This review is not open for sign-off.");
  if (findings.some((f) => f.decision === "PENDING")) throw new UserError("Accept or reject every finding before signing off.");
  await tx.update(contractReviews).set({ status: "COMPLETED", signedOffBy: a.userId, signedOffAt: new Date() }).where(eq(contractReviews.id, review.id));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "review.sign_off", resourceType: "contract_review", resourceId: review.id });
}
