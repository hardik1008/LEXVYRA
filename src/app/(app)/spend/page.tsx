import type { Metadata } from "next";
import Link from "next/link";
import { Receipt } from "lucide-react";
import { loadPage } from "@/server/page";
import { getSpend } from "@/server/domain/spend";
import { readableMatterOptions } from "@/server/domain/matters";
import { Card, EmptyState, PageHeader, SectionTitle, Table, td, th } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/labels";
import { Forbidden } from "@/components/forbidden";
import { formatDate } from "@/lib/format";
import { BudgetForm, FirmForm, InvoiceActions, InvoiceForm } from "./spend-forms";

export const metadata: Metadata = { title: "Outside counsel spend" };

function money(v: string | null, currency: string, locale: string) {
  if (v === null) return "—";
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(Number(v));
}

export default async function SpendPage() {
  const page = await loadPage("spend.read", async (tx, a) => ({ ...(await getSpend(tx, a)), matters: await readableMatterOptions(tx, a) }));
  if (!page.allowed) return <Forbidden what="outside counsel spend" />;
  const { ctx, data } = page;
  const loc = ctx.org.defaultLocale;
  const cur = ctx.org.defaultCurrency;
  const matterOpts = data.matters.map((m) => ({ id: m.id, label: `${m.reference} · ${m.title}` }));
  return (
    <>
      <PageHeader title="Outside counsel spend" description="Invoices from external firms, reviewed by a second person, with matter budgets. Totals are shown per currency and never converted." />
      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-8 min-w-0">
          {data.byFirm.length > 0 && (
            <section aria-labelledby="by-firm">
              <SectionTitle id="by-firm">By firm</SectionTitle>
              <Table label="Spend by firm">
                <thead><tr><th className={th}>Firm</th><th className={`${th} text-right`}>Approved & paid</th><th className={`${th} text-right`}>Awaiting review</th><th className={`${th} text-right`}>Disputed</th></tr></thead>
                <tbody>{data.byFirm.map((r) => (
                  <tr key={`${r.firm}-${r.currency}`}><td className={td}>{r.firm}</td><td className={`${td} text-right tabular-nums`}>{money(r.committed, r.currency, loc)}</td><td className={`${td} text-right tabular-nums`}>{money(r.pending, r.currency, loc)}</td><td className={`${td} text-right tabular-nums`}>{money(r.disputed, r.currency, loc)}</td></tr>
                ))}</tbody>
              </Table>
            </section>
          )}
          {(data.byMatter.length > 0 || data.budgets.length > 0) && (
            <section aria-labelledby="by-matter">
              <SectionTitle id="by-matter">Matters against budget</SectionTitle>
              <Table label="Spend by matter">
                <thead><tr><th className={th}>Matter</th><th className={`${th} text-right`}>Approved & paid</th><th className={`${th} text-right`}>Awaiting review</th><th className={`${th} text-right`}>Budget</th></tr></thead>
                <tbody>
                  {data.byMatter.map((r) => {
                    const over = r.budget !== null && Number(r.committed) > Number(r.budget);
                    return (
                      <tr key={`${r.matterId}-${r.currency}`}>
                        <td className={td}><Link href={`/matters/${r.matterId}`} className="hover:text-forest"><span className="font-mono text-xs text-muted mr-2">{r.reference}</span>{r.title}</Link></td>
                        <td className={`${td} text-right tabular-nums ${over ? "text-danger font-medium" : ""}`}>{money(r.committed, r.currency, loc)}</td>
                        <td className={`${td} text-right tabular-nums`}>{money(r.pending, r.currency, loc)}</td>
                        <td className={`${td} text-right tabular-nums`}>{r.budget ? money(r.budget, r.currency, loc) : <span className="text-faint">No budget in {r.currency}</span>}</td>
                      </tr>
                    );
                  })}
                  {data.budgets.filter((b) => !data.byMatter.some((m) => m.matterId === b.matterId && m.currency === b.currency)).map((b) => (
                    <tr key={`b-${b.matterId}`}>
                      <td className={td}><Link href={`/matters/${b.matterId}`} className="hover:text-forest"><span className="font-mono text-xs text-muted mr-2">{b.reference}</span>{b.title}</Link></td>
                      <td className={`${td} text-right tabular-nums`}>{money("0", b.currency, loc)}</td><td className={`${td} text-right`}>—</td>
                      <td className={`${td} text-right tabular-nums`}>{money(b.amount, b.currency, loc)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </section>
          )}
          <section aria-labelledby="invoices">
            <SectionTitle id="invoices">Invoices</SectionTitle>
            {data.invoices.length === 0 ? (
              <EmptyState icon={<Receipt className="size-6" />} title="No invoices recorded" description={data.canManage ? (data.firms.length ? "Record an invoice when it arrives. A second person approves or disputes it." : "Add the firms you instruct, then record their invoices.") : "Invoices recorded by legal operations will appear here."} />
            ) : (
              <Card className="divide-y divide-line">
                {data.invoices.map((i) => (
                  <div key={i.id} className="px-4 py-3 flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px]"><span className="font-medium">{i.firmName}</span> · {i.invoiceNumber} <StatusBadge value={i.status === "RECEIVED" ? "PENDING" : i.status === "PAID" ? "COMPLETED" : i.status === "DISPUTED" ? "DISPUTED" : "APPROVED"} label={i.status === "RECEIVED" ? "Awaiting review" : undefined} /></p>
                      <p className="text-xs text-muted">{formatDate(i.invoiceDate, { locale: loc })}{i.matterRef ? ` · ${i.matterRef}` : ""} · recorded by {i.recordedByName}</p>
                      {i.reviewNote && <p className="text-[13px] text-ink-2 mt-1">{i.reviewNote}</p>}
                    </div>
                    <p className="tabular-nums font-medium text-[14px]">{money(i.amount, i.currency, loc)}</p>
                    {data.canManage && <InvoiceActions id={i.id} status={i.status} mine={i.recordedBy === ctx.user.id} />}
                  </div>
                ))}
              </Card>
            )}
          </section>
        </div>
        {data.canManage && (
          <aside className="flex flex-col gap-6">
            {data.firms.length > 0 && <Card className="p-5"><SectionTitle>Record invoice</SectionTitle><InvoiceForm firms={data.firms.map((f) => ({ id: f.id, label: f.name }))} matters={matterOpts} currency={cur} /></Card>}
            <Card className="p-5"><SectionTitle>Firms ({data.firms.length})</SectionTitle><FirmForm /></Card>
            {matterOpts.length > 0 && <Card className="p-5"><SectionTitle>Matter budget</SectionTitle><BudgetForm matters={matterOpts} currency={cur} /></Card>}
          </aside>
        )}
      </div>
    </>
  );
}
