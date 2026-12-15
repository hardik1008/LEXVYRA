import type { Metadata } from "next";
import Link from "next/link";
import { loadPage } from "@/server/page";
import { auditFilterSchema, auditLog, orgMetrics } from "@/server/domain/reports";
import { Badge, Card, PageHeader, SectionTitle, Table, td, th } from "@/components/ui/primitives";
import { Forbidden } from "@/components/forbidden";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Reports" };

function Metric({ label, value, definition }: { label: string; value: string | number; definition: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs uppercase tracking-[0.06em] text-muted">{label}</p>
      <p className="font-serif text-[28px] leading-tight mt-1 tabular-nums">{value}</p>
      <p className="text-xs text-muted mt-1.5">{definition}</p>
    </Card>
  );
}

export default async function Reports({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const filter = auditFilterSchema.parse(await searchParams);
  const page = await loadPage("audit.read", async (tx, a) => ({ m: await orgMetrics(tx, a), log: await auditLog(tx, a, filter) }));
  if (!page.allowed) return <Forbidden what="reports" />;
  const { ctx, data } = page;
  const { m, log } = data;
  const loc = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  const qs = (p: Record<string, string | undefined>) => {
    const s = new URLSearchParams(Object.entries({ ...filter, ...p }).filter(([, v]) => v) as [string, string][]).toString();
    return s ? `/reports?${s}` : "/reports";
  };
  const chip = (label: string, p: Record<string, string | undefined>, active: boolean) => (
    <Link href={qs({ ...p, before: undefined })} aria-current={active ? "true" : undefined} className={`px-2.5 py-1 rounded-md text-[12.5px] border ${active ? "border-forest text-forest bg-forest-50" : "border-line text-muted hover:text-ink"}`}>{label}</Link>
  );
  return (
    <>
      <PageHeader title="Reports" description="Counts over your organisation's own records. Each figure states exactly what it measures." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-10">
        <Metric label="Open matters" value={m.openMatters} definition="Matters in intake, open or on hold, at any classification." />
        <Metric label="Matters opened" value={m.mattersOpened30} definition="Created in the last 30 days." />
        <Metric label="Documents" value={m.docs} definition="Non-archived documents in the vault." />
        <Metric label="Pending approvals" value={m.pendingApprovals} definition="Requests awaiting at least one decision." />
        <Metric label="Approval turnaround" value={m.approvalTurnaroundHrs == null ? "—" : `${m.approvalTurnaroundHrs} h`} definition="Median submit-to-outcome time for requests resolved in the last 30 days." />
        <Metric label="Overdue obligations" value={m.overdue} definition="Open obligations whose due date has passed." />
        <Metric label="Due in 30 days" value={m.due30} definition="Open obligations due today through the next 30 days." />
        <Metric label="VYRA questions" value={m.vyraAsked30} definition={`Last 30 days; ${m.vyraBlocked30} recorded without an answer because no AI provider is configured.`} />
      </div>
      <section aria-labelledby="audit">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
          <SectionTitle id="audit">Audit log</SectionTitle>
          <div className="flex flex-wrap gap-1.5">
            {chip("All", { result: undefined }, !filter.result)}
            {chip("Denied", { result: "DENIED" }, filter.result === "DENIED")}
            {chip("Failed", { result: "FAILURE" }, filter.result === "FAILURE")}
          </div>
        </div>
        <p className="text-[13px] text-muted mb-3">Append-only. Entries record who did what to which resource; they never contain document or record content. {m.denied30} access denial(s) in the last 30 days.</p>
        {log.rows.length === 0 ? <p className="text-sm text-muted">No matching events.</p> : (
          <Table label="Audit log">
            <thead><tr><th className={th}>When</th><th className={th}>Actor</th><th className={th}>Action</th><th className={th}>Resource</th><th className={th}>Result</th></tr></thead>
            <tbody>
              {log.rows.map((r) => (
                <tr key={r.id}>
                  <td className={`${td} whitespace-nowrap tabular-nums text-[13px]`}>{formatDateTime(r.createdAt, loc)}</td>
                  <td className={td}>{r.actorName ?? <span className="text-muted">System</span>}</td>
                  <td className={td}><Link href={qs({ action: r.action, before: undefined })} className="font-mono text-[12.5px] hover:text-forest">{r.action}</Link></td>
                  <td className={`${td} text-[13px]`}>{r.resourceType}{r.resourceId && <span className="block font-mono text-[11px] text-faint truncate max-w-[220px]">{r.resourceId}</span>}</td>
                  <td className={td}><Badge tone={r.result === "SUCCESS" ? "neutral" : "danger"}>{r.result.toLowerCase()}</Badge></td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <div className="flex gap-4 mt-3 text-[13px]">
          {filter.action && <Link href={qs({ action: undefined, before: undefined })} className="text-forest hover:underline">Clear action filter ({filter.action})</Link>}
          {log.next && <Link href={qs({ before: log.next })} className="text-forest hover:underline">Older entries →</Link>}
        </div>
      </section>
    </>
  );
}
