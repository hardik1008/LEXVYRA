import "server-only";
import { and, asc, desc, eq, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/server/db/client";
import { counselInvoices, lawFirms, matterBudgets, matters, user } from "@/server/db/schema";
import { audit } from "@/server/audit/audit";
import { UserError } from "@/server/actions";
import { AuthorizationError, hasPermission } from "@/server/permissions/policy";
import { matterReadable } from "@/server/permissions/access-sql";
import { getMatter, NotFoundError, type OrgActor } from "./matters";

/**
 * Outside counsel spend: firms, invoices and matter budgets. Amounts are exact
 * decimals stored as strings; totals are grouped by currency and never
 * converted (LEXVYRA holds no exchange-rate source).
 */

const money = z.string().trim().regex(/^\d{1,12}(\.\d{1,2})?$/, "Enter an amount like 1250.00").refine((v) => Number(v) > 0, "Enter an amount above zero.");
const currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a three-letter currency code.");
const requireRead = (a: OrgActor) => { if (!hasPermission(a.role, "spend.read")) throw new AuthorizationError(); };
const requireManage = (a: OrgActor) => { if (!hasPermission(a.role, "spend.manage")) throw new AuthorizationError("Only legal administrators and legal operations can manage spend."); };

/** Invoices are visible with spend.read, but one linked to a matter only if that matter is readable. */
const invoiceVisible = (a: OrgActor) => or(isNull(counselInvoices.matterId), sql`exists (select 1 from ${matters} where ${matters.id} = ${counselInvoices.matterId} and ${matterReadable(a)})`)!;

export const firmSchema = z.object({ name: z.string().trim().min(2).max(200) });

export async function addFirm(tx: Tx, a: OrgActor, input: z.infer<typeof firmSchema>) {
  requireManage(a);
  const [dup] = await tx.select({ id: lawFirms.id }).from(lawFirms).where(and(eq(lawFirms.orgId, a.orgId), sql`lower(${lawFirms.name}) = lower(${input.name})`));
  if (dup) throw new UserError("That firm is already listed.");
  const [f] = await tx.insert(lawFirms).values({ orgId: a.orgId, name: input.name, createdBy: a.userId }).returning({ id: lawFirms.id });
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "spend.firm_add", resourceType: "law_firm", resourceId: f.id });
  return f;
}

export const invoiceSchema = z.object({
  firmId: z.string().uuid("Choose a firm."),
  matterId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  invoiceNumber: z.string().trim().min(1).max(100),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date."),
  amount: money,
  currency,
  notes: z.string().trim().max(2000).optional().transform((v) => v || null),
});

export async function recordInvoice(tx: Tx, a: OrgActor, input: z.infer<typeof invoiceSchema>) {
  requireManage(a);
  const [f] = await tx.select({ id: lawFirms.id }).from(lawFirms).where(and(eq(lawFirms.id, input.firmId), eq(lawFirms.orgId, a.orgId)));
  if (!f) throw new UserError("Firm not found.");
  if (input.matterId) await getMatter(tx, a, input.matterId); // must be able to read the matter it is charged to
  const [dup] = await tx.select({ id: counselInvoices.id }).from(counselInvoices).where(and(eq(counselInvoices.firmId, f.id), eq(counselInvoices.invoiceNumber, input.invoiceNumber)));
  if (dup) throw new UserError("This firm's invoice number is already recorded.");
  const [i] = await tx.insert(counselInvoices).values({ orgId: a.orgId, recordedBy: a.userId, ...input }).returning({ id: counselInvoices.id });
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "spend.invoice_record", resourceType: "counsel_invoice", resourceId: i.id, metadata: { amount: input.amount, currency: input.currency } });
  return i;
}

export const reviewSchema = z.object({
  invoiceId: z.string().uuid(),
  status: z.enum(["APPROVED", "DISPUTED", "PAID"]),
  note: z.string().trim().max(1000).optional().transform((v) => v || null),
});

/** RECEIVED → APPROVED | DISPUTED (by someone other than the recorder); DISPUTED → APPROVED; APPROVED → PAID. */
export async function reviewInvoice(tx: Tx, a: OrgActor, input: z.infer<typeof reviewSchema>) {
  requireManage(a);
  const [inv] = await tx.select().from(counselInvoices).where(and(eq(counselInvoices.id, input.invoiceId), eq(counselInvoices.orgId, a.orgId), invoiceVisible(a)));
  if (!inv) throw new NotFoundError();
  const allowed: Record<string, string[]> = { RECEIVED: ["APPROVED", "DISPUTED"], DISPUTED: ["APPROVED"], APPROVED: ["PAID"], PAID: [] };
  if (!allowed[inv.status].includes(input.status)) throw new UserError(`An invoice that is ${inv.status.toLowerCase()} cannot be marked ${input.status.toLowerCase()}.`);
  if (input.status === "DISPUTED" && !input.note) throw new UserError("Say what is disputed.");
  if (input.status !== "PAID" && inv.recordedBy === a.userId) throw new AuthorizationError("Someone other than the person who recorded this invoice must review it.");
  await tx.update(counselInvoices).set(input.status === "PAID"
    ? { status: "PAID", paidAt: new Date() }
    : { status: input.status, reviewedBy: a.userId, reviewedAt: new Date(), reviewNote: input.note })
    .where(eq(counselInvoices.id, inv.id));
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "spend.invoice_review", resourceType: "counsel_invoice", resourceId: inv.id, metadata: { from: inv.status, to: input.status } });
}

export const budgetSchema = z.object({ matterId: z.string().uuid(), amount: money, currency });

export async function setMatterBudget(tx: Tx, a: OrgActor, input: z.infer<typeof budgetSchema>) {
  requireManage(a);
  await getMatter(tx, a, input.matterId);
  await tx.insert(matterBudgets).values({ orgId: a.orgId, matterId: input.matterId, amount: input.amount, currency: input.currency, setBy: a.userId })
    .onConflictDoUpdate({ target: matterBudgets.matterId, set: { amount: input.amount, currency: input.currency, setBy: a.userId, updatedAt: new Date() } });
  await audit(tx, { orgId: a.orgId, actorUserId: a.userId, action: "spend.budget_set", resourceType: "matter", resourceId: input.matterId, metadata: { amount: input.amount, currency: input.currency } });
}

export async function getSpend(tx: Tx, a: OrgActor) {
  requireRead(a);
  const visible = and(eq(counselInvoices.orgId, a.orgId), invoiceVisible(a));
  const invoices = await tx.select({
      id: counselInvoices.id, invoiceNumber: counselInvoices.invoiceNumber, invoiceDate: counselInvoices.invoiceDate, amount: counselInvoices.amount,
      currency: counselInvoices.currency, status: counselInvoices.status, notes: counselInvoices.notes, reviewNote: counselInvoices.reviewNote,
      recordedBy: counselInvoices.recordedBy, recordedByName: user.name, firmName: lawFirms.name, matterId: counselInvoices.matterId,
      matterRef: sql<string | null>`(select reference from matters m where m.id = counsel_invoices.matter_id)`,
    })
    .from(counselInvoices).innerJoin(lawFirms, eq(lawFirms.id, counselInvoices.firmId)).innerJoin(user, eq(user.id, counselInvoices.recordedBy))
    .where(visible).orderBy(desc(counselInvoices.invoiceDate), desc(counselInvoices.createdAt)).limit(500);
  // Totals in SQL (exact numeric), excluding disputed invoices from committed spend.
  const byFirm = await tx.select({
      firm: lawFirms.name, currency: counselInvoices.currency,
      committed: sql<string>`sum(${counselInvoices.amount}) filter (where ${counselInvoices.status} in ('APPROVED','PAID'))`,
      pending: sql<string>`sum(${counselInvoices.amount}) filter (where ${counselInvoices.status} = 'RECEIVED')`,
      disputed: sql<string>`sum(${counselInvoices.amount}) filter (where ${counselInvoices.status} = 'DISPUTED')`,
    })
    .from(counselInvoices).innerJoin(lawFirms, eq(lawFirms.id, counselInvoices.firmId)).where(visible)
    .groupBy(lawFirms.name, counselInvoices.currency).orderBy(asc(lawFirms.name));
  const byMatter = await tx.select({
      matterId: matters.id, reference: matters.reference, title: matters.title, currency: counselInvoices.currency,
      committed: sql<string>`coalesce(sum(${counselInvoices.amount}) filter (where ${counselInvoices.status} in ('APPROVED','PAID')), 0)`,
      pending: sql<string>`coalesce(sum(${counselInvoices.amount}) filter (where ${counselInvoices.status} = 'RECEIVED'), 0)`,
      budget: sql<string | null>`(select b.amount from matter_budgets b where b.matter_id = matters.id and b.currency = counsel_invoices.currency)`,
    })
    .from(counselInvoices).innerJoin(matters, eq(matters.id, counselInvoices.matterId))
    .where(and(visible, matterReadable(a)))
    .groupBy(matters.id, matters.reference, matters.title, counselInvoices.currency).orderBy(asc(matters.reference));
  const firms = await tx.select({ id: lawFirms.id, name: lawFirms.name }).from(lawFirms).where(eq(lawFirms.orgId, a.orgId)).orderBy(asc(lawFirms.name));
  const budgets = await tx.select({ matterId: matterBudgets.matterId, amount: matterBudgets.amount, currency: matterBudgets.currency, reference: matters.reference, title: matters.title })
    .from(matterBudgets).innerJoin(matters, eq(matters.id, matterBudgets.matterId)).where(and(eq(matterBudgets.orgId, a.orgId), matterReadable(a)));
  return { invoices, byFirm, byMatter, firms, budgets, canManage: hasPermission(a.role, "spend.manage") };
}
