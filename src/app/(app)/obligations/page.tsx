import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { loadPage } from "@/server/page";
import { listObligations, OBLIGATION_TYPES } from "@/server/domain/obligations";
import { memberDirectory } from "@/server/domain/approvals";
import { readableMatterOptions } from "@/server/domain/matters";
import { listEntities } from "@/server/domain/company";
import { hasPermission } from "@/server/permissions/policy";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { ClassificationBadge, StatusBadge } from "@/components/labels";
import { Forbidden } from "@/components/forbidden";
import { daysUntil, formatDate, formatDateTime, humanize } from "@/lib/format";
import { CloseObligation, NewObligation } from "./obligation-forms";

export const metadata: Metadata = { title: "Obligations" };

export default async function Obligations({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const view = (await searchParams).view === "closed" ? "completed" : "open";
  const page = await loadPage("obligations.read", async (tx, a) => {
    const manage = hasPermission(a.role, "obligations.manage");
    return {
      items: await listObligations(tx, a, view),
      members: manage ? (await memberDirectory(tx, a)).filter((m) => m.role !== "EXTERNAL_COUNSEL" && m.role !== "VIEWER") : [],
      matters: manage ? await readableMatterOptions(tx, a) : [],
      entities: manage ? await listEntities(tx, a) : [],
    };
  });
  if (!page.allowed) return <Forbidden what="obligations" />;
  const { ctx, data } = page;
  const manage = hasPermission(ctx.role, "obligations.manage");
  const loc = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  const tab = (v: string, label: string, active: boolean) => (
    <Link href={v === "open" ? "/obligations" : "/obligations?view=closed"} aria-current={active ? "page" : undefined}
      className={`px-3 py-1.5 rounded-md text-[13px] ${active ? "bg-surface border border-line text-ink" : "text-muted hover:text-ink"}`}>{label}</Link>
  );
  return (
    <>
      <PageHeader title="Obligations" description="Deadlines your organisation must meet: renewals, filings, contractual commitments. Each has an owner and a recorded outcome."
        actions={manage && <NewObligation types={OBLIGATION_TYPES} members={data.members} matters={data.matters} entities={data.entities} />} />
      <nav className="flex gap-1 mb-4" aria-label="Obligation views">{tab("open", "Open", view === "open")}{tab("closed", "Closed", view !== "open")}</nav>
      {data.items.length === 0 ? (
        <EmptyState icon={<CalendarClock className="size-6" />} title={view === "open" ? "No open obligations" : "Nothing closed yet"} description={view === "open" && manage ? "Record the deadlines you track today in spreadsheets or calendars." : undefined} />
      ) : (
        <div className="flex flex-col gap-2">
          {data.items.map((o) => {
            const d = daysUntil(o.dueDate);
            const due = o.status !== "OPEN" ? null : d < 0 ? <Badge tone="danger">{-d} day(s) overdue</Badge> : d <= o.reminderDaysBefore ? <Badge tone="warning">Due in {d} day(s)</Badge> : <span className="text-xs text-muted">Due in {d} days</span>;
            const canClose = o.status === "OPEN" && (manage || o.ownerUserId === ctx.user.id);
            return (
              <Card key={o.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-medium">{o.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span className="tabular-nums text-ink-2">{formatDate(o.dueDate, loc)}</span>{due}
                      <Badge>{humanize(o.obligationType)}</Badge><ClassificationBadge value={o.classification} />
                      <span>Owner: {o.ownerName ?? "unassigned"}</span>
                      {o.matterRef && o.matterId && <Link href={`/matters/${o.matterId}`} className="hover:text-forest">· {o.matterRef}</Link>}
                      {o.entityName && <span>· {o.entityName}</span>}
                    </div>
                    {o.description && <p className="mt-2 text-[13.5px] text-ink-2 whitespace-pre-wrap max-w-3xl">{o.description}</p>}
                    {o.status !== "OPEN" && <p className="mt-2 text-[13px]"><StatusBadge value={o.status} /> <span className="text-muted">{formatDateTime(o.completedAt, loc)}</span> — {o.completionNote}</p>}
                  </div>
                  {canClose && <CloseObligation id={o.id} canWaive={manage} />}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
