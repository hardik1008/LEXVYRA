import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { counselInvoices } from "@/server/db/schema";
import { createMatter, createMatterSchema, type OrgActor } from "@/server/domain/matters";
import { addFirm, getSpend, invoiceSchema, recordInvoice, reviewInvoice, setMatterBudget, budgetSchema } from "@/server/domain/spend";
import { addMember, as, makeOrg, makeUser } from "./helpers";

let owner: OrgActor, ops: OrgActor, ladmin: OrgActor, lawyer: OrgActor, member: OrgActor;
let firmId: string, openMatter: string, secretMatter: string;

beforeAll(async () => {
  const ids = await Promise.all(["sp-owner", "sp-ops", "sp-ladmin", "sp-lawyer", "sp-member"].map(makeUser));
  const org = await makeOrg(ids[0], "Spend Org");
  owner = { userId: ids[0], orgId: org, role: "OWNER" };
  ops = await addMember(org, ids[1], "LEGAL_OPERATIONS");
  ladmin = await addMember(org, ids[2], "LEGAL_ADMIN");
  lawyer = await addMember(org, ids[3], "LAWYER");
  member = await addMember(org, ids[4], "MEMBER");
  firmId = (await as(ops, (tx) => addFirm(tx, ops, { name: "Example & Partners LLP" }))).id;
  openMatter = (await as(ladmin, (tx) => createMatter(tx, ladmin, createMatterSchema.parse({ title: "Supplier dispute", matterType: "Commercial contract", classification: "INTERNAL" })))).id;
  secretMatter = (await as(ladmin, (tx) => createMatter(tx, ladmin, createMatterSchema.parse({ title: "Regulator inquiry", matterType: "Commercial contract", classification: "RESTRICTED" })))).id;
});

const inv = (n: string, amount: string, matterId = "", currency = "USD") => invoiceSchema.parse({ firmId, matterId, invoiceNumber: n, invoiceDate: "2026-11-30", amount, currency });

describe("outside counsel spend", () => {
  it("requires a second person to approve, and tracks totals exactly per currency", async () => {
    const a = await as(ops, (tx) => recordInvoice(tx, ops, inv("INV-1", "1000.10", openMatter)));
    const b = await as(ops, (tx) => recordInvoice(tx, ops, inv("INV-2", "2000.20", openMatter)));
    await as(ops, (tx) => recordInvoice(tx, ops, inv("INV-3", "500", "", "EUR")));
    await expect(as(ops, (tx) => reviewInvoice(tx, ops, { invoiceId: a.id, status: "APPROVED", note: null }))).rejects.toThrow(/Someone other/);
    await expect(as(ops, (tx) => tx.update(counselInvoices).set({ status: "APPROVED", reviewedBy: ops.userId }).where(eq(counselInvoices.id, a.id)))).rejects.toThrow();
    await as(ladmin, (tx) => reviewInvoice(tx, ladmin, { invoiceId: a.id, status: "APPROVED", note: null }));
    await as(ladmin, (tx) => reviewInvoice(tx, ladmin, { invoiceId: b.id, status: "APPROVED", note: null }));
    await expect(as(ladmin, (tx) => reviewInvoice(tx, ladmin, { invoiceId: a.id, status: "DISPUTED", note: "late" }))).rejects.toThrow(/cannot be marked/);
    await as(ops, (tx) => reviewInvoice(tx, ops, { invoiceId: a.id, status: "PAID", note: null }));
    await as(ops, (tx) => setMatterBudget(tx, ops, budgetSchema.parse({ matterId: openMatter, amount: "2500", currency: "usd" })));

    const s = await as(lawyer, (tx) => getSpend(tx, lawyer));
    expect(s.byFirm.find((r) => r.currency === "USD")!.committed).toBe("3000.30");
    expect(s.byFirm.find((r) => r.currency === "EUR")!.pending).toBe("500.00");
    const m = s.byMatter.find((r) => r.matterId === openMatter)!;
    expect(m).toMatchObject({ committed: "3000.30", budget: "2500.00" });
  });

  it("rejects duplicates and bad amounts, and requires a reason to dispute", async () => {
    await expect(as(ops, (tx) => recordInvoice(tx, ops, inv("INV-1", "10")))).rejects.toThrow(/already recorded/);
    expect(() => inv("X", "-5")).toThrow();
    expect(() => inv("X", "1.234")).toThrow();
    const c = await as(ops, (tx) => recordInvoice(tx, ops, inv("INV-9", "10")));
    await expect(as(ladmin, (tx) => reviewInvoice(tx, ladmin, { invoiceId: c.id, status: "DISPUTED", note: null }))).rejects.toThrow(/disputed/);
  });

  it("hides invoices on matters the viewer cannot read and limits who manages spend", async () => {
    await as(ladmin, (tx) => recordInvoice(tx, ladmin, inv("INV-S", "9999", secretMatter)));
    const forOwner = await as(owner, (tx) => getSpend(tx, owner));
    expect(forOwner.invoices.map((i) => i.invoiceNumber)).not.toContain("INV-S");
    expect(forOwner.canManage).toBe(false);
    const forAdmin = await as(ladmin, (tx) => getSpend(tx, ladmin));
    expect(forAdmin.invoices.map((i) => i.invoiceNumber)).toContain("INV-S");
    await expect(as(member, (tx) => getSpend(tx, member))).rejects.toThrow();
    await expect(as(lawyer, (tx) => recordInvoice(tx, lawyer, inv("INV-L", "1")))).rejects.toThrow();
    await expect(as(ops, (tx) => recordInvoice(tx, ops, inv("INV-T", "1", secretMatter)))).rejects.toThrow(); // cannot charge an unreadable matter
  });
});
