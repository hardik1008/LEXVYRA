import { beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { documentPassages } from "@/server/db/schema";
import { uploadDocument, uploadMetaSchema } from "@/server/domain/documents";
import { extractVersion, getDocumentEvidence, searchPassages } from "@/server/domain/evidence";
import { retrieveContext } from "@/server/domain/vyra";
import type { OrgActor } from "@/server/domain/matters";
import { makePdf } from "../support/fixtures";
import { addMember, as, makeOrg, makeUser } from "./helpers";

let owner: OrgActor, lawyer: OrgActor, viewer: OrgActor, other: OrgActor;
const word = `zephyrine${Date.now()}`; // unique search term per run

const upload = (a: OrgActor, name: string, bytes: Uint8Array, classification: string) =>
  uploadDocument(a, { name, bytes }, uploadMetaSchema.parse({ documentType: "Contract", classification }));

beforeAll(async () => {
  const o = await makeUser("ev-owner"), l = await makeUser("ev-lawyer"), v = await makeUser("ev-viewer"), x = await makeUser("ev-other");
  const org = await makeOrg(o, "Evidence Org");
  owner = { userId: o, orgId: org, role: "OWNER" };
  lawyer = await addMember(org, l, "LAWYER");
  viewer = await addMember(org, v, "VIEWER");
  other = { userId: x, orgId: await makeOrg(x, "Other Org"), role: "OWNER" };
});

describe("document evidence engine", () => {
  it("extracts citable passages with pages and clause numbers from a stored PDF", async () => {
    const pdf = makePdf([["SERVICES AGREEMENT", `1.1 The Supplier shall deliver the ${word} services.`], ["2.1 Fees are payable within 30 days."]]);
    const { documentId, versionId } = await upload(lawyer, "msa.pdf", pdf, "INTERNAL");
    const r = await extractVersion(lawyer, documentId, versionId);
    expect(r.status).toBe("SUCCEEDED");
    const ev = await as(lawyer, (tx) => getDocumentEvidence(tx, lawyer, documentId));
    expect(ev.current).toMatchObject({ parser: "unpdf", pageCount: 2, status: "SUCCEEDED" });
    expect(ev.current?.sourceSha256).toMatch(/^[0-9a-f]{64}$/);
    const clause = ev.passages.find((p) => p.clauseRef === "1.1");
    expect(clause).toMatchObject({ page: 1, kind: "CLAUSE" });
    expect(ev.passages.find((p) => p.clauseRef === "2.1")?.page).toBe(2);
  });

  it("replaces the current extraction on reprocess and keeps passages immutable", async () => {
    const { documentId, versionId } = await upload(lawyer, "nda.txt", new TextEncoder().encode("1. Term\nTwo years."), "INTERNAL");
    const first = await extractVersion(lawyer, documentId, versionId);
    const second = await extractVersion(lawyer, documentId, versionId);
    const ev = await as(lawyer, (tx) => getDocumentEvidence(tx, lawyer, documentId));
    expect(ev.current?.id).toBe(second.extractionId);
    expect(ev.current?.id).not.toBe(first.extractionId);
    await expect(as(lawyer, (tx) => tx.update(documentPassages).set({ text: "tampered" }).where(eq(documentPassages.documentId, documentId)))).rejects.toThrow();
  });

  it("records unsupported formats honestly instead of guessing", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const { documentId, versionId } = await upload(lawyer, "scan.png", png, "INTERNAL");
    expect((await extractVersion(lawyer, documentId, versionId)).status).toBe("UNSUPPORTED");
    const ev = await as(lawyer, (tx) => getDocumentEvidence(tx, lawyer, documentId));
    expect(ev.current).toBeNull();
    expect(ev.latest?.errorMessage).toMatch(/not available/);
  });

  it("does not let read-only members reprocess", async () => {
    const { documentId, versionId } = await upload(lawyer, "ro.txt", new TextEncoder().encode("Some text."), "INTERNAL");
    await expect(extractVersion(viewer, documentId, versionId)).rejects.toThrow();
  });

  it("only returns search hits from documents the searcher may read", async () => {
    const secret = `${word}restricted`;
    const { documentId, versionId } = await upload(lawyer, "secret.txt", new TextEncoder().encode(`Confidential settlement: ${secret}.`), "RESTRICTED");
    await extractVersion(lawyer, documentId, versionId);
    expect((await as(lawyer, (tx) => searchPassages(tx, lawyer, secret))).map((h) => h.documentId)).toContain(documentId);
    expect(await as(owner, (tx) => searchPassages(tx, owner, secret))).toHaveLength(0); // OWNER is not automatically cleared for RESTRICTED
    expect(await as(other, (tx) => searchPassages(tx, other, secret))).toHaveLength(0);
    expect((await as(viewer, (tx) => searchPassages(tx, viewer, word))).length).toBeGreaterThan(0); // INTERNAL doc is visible
  });
});

describe("VYRA document retrieval", () => {
  it("supplies readable passages as cited context and withholds restricted ones", async () => {
    const term = `${word}indemnity`;
    const open = await upload(lawyer, "open.txt", new TextEncoder().encode(`7.2 The ${term} cap is twelve months of fees.`), "INTERNAL");
    await extractVersion(lawyer, open.documentId, open.versionId);
    const hidden = await upload(lawyer, "hidden.txt", new TextEncoder().encode(`9.1 Secret ${term} side letter.`), "RESTRICTED");
    await extractVersion(lawyer, hidden.documentId, hidden.versionId);

    const forOwner = await as(owner, (tx) => retrieveContext(tx, owner, `What is the ${term} cap?`));
    const passages = forOwner.filter((c) => c.kind === "PASSAGE");
    expect(passages.map((p) => p.statement).join(" ")).toContain("twelve months");
    expect(passages.map((p) => p.statement).join(" ")).not.toContain("side letter");
    expect(passages[0]).toMatchObject({ status: "DOCUMENT_TEXT" });
    expect(passages[0].subject).toContain("clause 7.2");

    const forLawyer = await as(lawyer, (tx) => retrieveContext(tx, lawyer, `What is the ${term} cap?`));
    expect(forLawyer.filter((c) => c.kind === "PASSAGE")).toHaveLength(2);
  });
});

describe("row-level security coverage", () => {
  it("forces RLS on every table that carries an org_id", async () => {
    const rows = await as(owner, (tx) => tx.execute<{ table: string; forced: boolean; enabled: boolean }>(sql`
      select c.relname as table, c.relforcerowsecurity as forced, c.relrowsecurity as enabled
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped
      where n.nspname = 'public' and c.relkind = 'r'`));
    const list = rows.rows;
    expect(list.length).toBeGreaterThan(10);
    expect(list.filter((r) => !r.forced || !r.enabled).map((r) => r.table)).toEqual([]);
  });
});
