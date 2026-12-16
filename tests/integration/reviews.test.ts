import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { contractReviewFindings } from "@/server/db/schema";
import { uploadDocument, uploadMetaSchema } from "@/server/domain/documents";
import { extractVersion } from "@/server/domain/evidence";
import { activateVersion, addPosition, createPlaybook, createPlaybookSchema, getPlaybook, positionSchema } from "@/server/domain/playbooks";
import { decideFinding, getReview, listDocumentReviews, signOffReview, startReview } from "@/server/domain/reviews";
import type { AIProvider } from "@/server/ai/types";
import type { OrgActor } from "@/server/domain/matters";
import { addMember, as, makeOrg, makeUser } from "./helpers";

let owner: OrgActor, legalAdmin: OrgActor, lawyer: OrgActor, member: OrgActor, outsider: OrgActor;
let playbookId: string, documentId: string, restrictedDoc: string;

const contract = "MASTER SERVICES AGREEMENT\n\n9.1 The Supplier's total liability is capped at eighteen months of fees.\n\n14.2 This agreement is governed by the laws of England and Wales.";

beforeAll(async () => {
  const o = await makeUser("rv-owner"), la = await makeUser("rv-ladmin"), l = await makeUser("rv-lawyer"), m = await makeUser("rv-member"), x = await makeUser("rv-x");
  const org = await makeOrg(o, "Review Org");
  owner = { userId: o, orgId: org, role: "OWNER" };
  legalAdmin = await addMember(org, la, "LEGAL_ADMIN");
  lawyer = await addMember(org, l, "LAWYER");
  member = await addMember(org, m, "MEMBER");
  outsider = { userId: x, orgId: await makeOrg(x, "Outside"), role: "OWNER" };

  playbookId = (await as(legalAdmin, (tx) => createPlaybook(tx, legalAdmin, createPlaybookSchema.parse({ name: "MSA standard", contractType: "Master services agreement" })))).id;
  const { versions } = await as(legalAdmin, (tx) => getPlaybook(tx, legalAdmin, playbookId));
  for (const [clauseType, preferredPosition, fallbackPosition] of [["Limitation of liability", "Cap at 12 months fees", "Cap at 24 months fees"], ["Governing law", "England and Wales", ""], ["Audit rights", "Annual audit on notice", ""]]) {
    await as(legalAdmin, (tx) => addPosition(tx, legalAdmin, positionSchema.parse({ versionId: versions[0].id, clauseType, preferredPosition, fallbackPosition })));
  }
  await as(legalAdmin, (tx) => activateVersion(tx, legalAdmin, versions[0].id));

  const up = await uploadDocument(lawyer, { name: "msa.txt", bytes: new TextEncoder().encode(contract) }, uploadMetaSchema.parse({ documentType: "Contract", classification: "INTERNAL" }));
  await extractVersion(lawyer, up.documentId, up.versionId);
  documentId = up.documentId;
  const r = await uploadDocument(lawyer, { name: "side.txt", bytes: new TextEncoder().encode("1. Secret side letter terms.") }, uploadMetaSchema.parse({ documentType: "Contract", classification: "RESTRICTED" }));
  await extractVersion(lawyer, r.documentId, r.versionId);
  restrictedDoc = r.documentId;
});

/** Test adapter: answers from the prompt it is given; no network, no paid calls. */
function fakeProvider(answer: (prompt: string) => string): AIProvider & { prompts: string[] } {
  const prompts: string[] = [];
  return { id: "test", model: "test-model", prompts, generate: async (r) => { prompts.push(r.prompt); return { text: answer(r.prompt), inputTokens: 100, outputTokens: 50, servedModel: "test-model" }; } };
}

describe("contract review", () => {
  it("records a BLOCKED review and calls no model when no provider is configured", async () => {
    const r = await startReview(lawyer, { documentId, playbookId }, null);
    expect(r.run).toBeNull();
    const rv = await as(lawyer, (tx) => getReview(tx, lawyer, r.reviewId));
    expect(rv.review).toMatchObject({ status: "BLOCKED", blockedReason: "NO_PROVIDER_CONFIGURED" });
    expect(rv.findings).toHaveLength(0);
  });

  it("stores validated, evidence-linked findings for a lawyer to decide, then signs off", async () => {
    const fake = fakeProvider((prompt) => {
      const n = (needle: string) => Number(new RegExp(`<passage n="(\\d+)"[^>]*>[^<]*${needle}`).exec(prompt)![1]);
      return JSON.stringify({ summary: "Liability cap is above preferred.", findings: [
        { position: "S1", assessment: "WITHIN_FALLBACK", explanation: "18 months is within the 24 month fallback.", evidence: [n("eighteen")], suggested_language: "Cap at 12 months of fees." },
        { position: "S2", assessment: "MEETS_PREFERRED", explanation: "English law.", evidence: [n("England"), 999] },
        { position: "S3", assessment: "NOT_FOUND", explanation: "No audit clause.", evidence: [] },
      ] });
    });
    const r = await startReview(lawyer, { documentId, playbookId }, fake);
    await r.run!();
    expect(fake.prompts[0]).toContain("eighteen months");
    expect(fake.prompts[0]).not.toContain("Secret side letter");

    const rv = await as(lawyer, (tx) => getReview(tx, lawyer, r.reviewId));
    expect(rv.review.status).toBe("AWAITING_REVIEW");
    expect(rv.findings.map((f) => f.assessment)).toEqual(["WITHIN_FALLBACK", "MEETS_PREFERRED", "NOT_FOUND"]);
    expect(rv.findings[0].passages[0].clauseRef).toBe("9.1");
    expect(rv.findings[1].explanation).toMatch(/did not exist/);

    // Members can see the review but cannot decide; nobody can sign off with undecided findings.
    await expect(as(member, (tx) => decideFinding(tx, member, { reviewId: r.reviewId, findingId: rv.findings[0].id, decision: "ACCEPTED", note: null }))).rejects.toThrow();
    await expect(as(lawyer, (tx) => signOffReview(tx, lawyer, r.reviewId))).rejects.toThrow(/every finding/);
    for (const f of rv.findings) await as(lawyer, (tx) => decideFinding(tx, lawyer, { reviewId: r.reviewId, findingId: f.id, decision: "ACCEPTED", note: null }));
    await as(lawyer, (tx) => signOffReview(tx, lawyer, r.reviewId));
    const done = await as(lawyer, (tx) => getReview(tx, lawyer, r.reviewId));
    expect(done.review.status).toBe("COMPLETED");
    expect(done.canDecide).toBe(false);
  });

  it("never lets the application rewrite what the model produced", async () => {
    await expect(as(lawyer, (tx) => tx.update(contractReviewFindings).set({ assessment: "MEETS_PREFERRED" }).where(eq(contractReviewFindings.orgId, lawyer.orgId)))).rejects.toThrow();
  });

  it("fails closed on malformed model output and stores nothing from it", async () => {
    const r = await startReview(lawyer, { documentId, playbookId }, fakeProvider(() => "Sure! The contract looks fine."));
    await r.run!();
    const rv = await as(lawyer, (tx) => getReview(tx, lawyer, r.reviewId));
    expect(rv.review).toMatchObject({ status: "FAILED", errorCode: "INVALID_OUTPUT" });
    expect(rv.findings).toHaveLength(0);
  });

  it("follows document access: hidden from those who cannot read the document", async () => {
    const r = await startReview(lawyer, { documentId: restrictedDoc, playbookId }, null);
    await expect(as(owner, (tx) => getReview(tx, owner, r.reviewId))).rejects.toThrow();
    await expect(as(owner, (tx) => listDocumentReviews(tx, owner, restrictedDoc))).rejects.toThrow();
    await expect(as(outsider, (tx) => getReview(tx, outsider, r.reviewId))).rejects.toThrow();
    await expect(startReview(owner, { documentId, playbookId }, null)).rejects.toThrow(); // OWNER lacks reviews.run
  });
});
