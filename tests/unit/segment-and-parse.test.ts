import { describe, expect, it } from "vitest";
import { clauseRefOf, isHeading, MAX_PASSAGE_CHARS, segment } from "@/server/documents/segment";
import { parseDocument, parserFor } from "@/server/documents/parse";
import { makeDocx, makePdf } from "../support/fixtures";

describe("segmentation", () => {
  it("detects numbered clause references but not bare numbers", () => {
    expect(clauseRefOf("12.3 The Supplier shall")).toBe("12.3");
    expect(clauseRefOf("4. Payment terms apply")).toBe("4");
    expect(clauseRefOf("2) Notices")).toBe("2");
    expect(clauseRefOf("10 days after notice")).toBeNull();
    expect(clauseRefOf("2024 was a year")).toBeNull();
  });

  it("recognises headings", () => {
    expect(isHeading("MASTER SERVICES AGREEMENT")).toBe(true);
    expect(isHeading("Schedule 2 Pricing")).toBe(true);
    expect(isHeading("1. Definitions")).toBe(true);
    expect(isHeading("The parties agree as follows.")).toBe(false);
  });

  it("splits text into headings, clauses and paragraphs in order", () => {
    const text = "SERVICES AGREEMENT\n\nThis agreement is made between A and B.\n1.1 The Supplier shall provide\nthe Services diligently.\n1.2 The Customer shall pay invoices within 30 days.\n\nSigned by both parties.";
    const p = segment([text], false);
    expect(p.map((x) => x.kind)).toEqual(["HEADING", "PARAGRAPH", "CLAUSE", "CLAUSE", "PARAGRAPH"]);
    expect(p[2]).toMatchObject({ clauseRef: "1.1", text: "1.1 The Supplier shall provide the Services diligently.", page: null });
    expect(p[3].clauseRef).toBe("1.2");
  });

  it("keeps page numbers for paged sources and caps passage length", () => {
    const long = "This is a sentence about obligations. ".repeat(200);
    const p = segment(["Intro text.", long], true);
    expect(p[0].page).toBe(1);
    expect(p.slice(1).every((x) => x.page === 2 && x.text.length <= MAX_PASSAGE_CHARS)).toBe(true);
    expect(p.length).toBeGreaterThan(2);
  });

  it("is deterministic", () => {
    const t = ["1. Term\nThe term is two years.\n\n2. Termination for convenience on 90 days notice."];
    expect(segment(t, true)).toEqual(segment(t, true));
  });
});

describe("parsing", () => {
  it("selects parsers by detected MIME and refuses the rest honestly", async () => {
    expect(parserFor("application/pdf")).toBe("pdf");
    expect(parserFor("text/plain; charset=utf-8")).toBe("text");
    expect(parserFor("image/png")).toBeNull();
    const r = await parseDocument(new Uint8Array([1, 2, 3]), "image/png");
    expect(r.status).toBe("UNSUPPORTED");
  });

  it("extracts per-page text from a PDF", async () => {
    const r = await parseDocument(makePdf([["MUTUAL NDA", "1. Confidential Information means any information."], ["2. Term is three years."]]), "application/pdf");
    expect(r.status).toBe("SUCCEEDED");
    if (r.status !== "SUCCEEDED") return;
    expect(r.paged).toBe(true);
    expect(r.pages).toHaveLength(2);
    expect(r.pages[0]).toContain("Confidential Information");
    expect(r.pages[1]).toContain("three years");
  });

  it("reports a PDF without a text layer as unsupported (no OCR)", async () => {
    const r = await parseDocument(makePdf([[]]), "application/pdf");
    expect(r).toMatchObject({ status: "UNSUPPORTED" });
  });

  it("extracts text from a Word document", async () => {
    const r = await parseDocument(await makeDocx(["Supply Agreement", "3.1 Liability is capped at fees paid."]), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(r.status).toBe("SUCCEEDED");
    if (r.status === "SUCCEEDED") expect(r.pages[0]).toContain("Liability is capped");
  });
});
