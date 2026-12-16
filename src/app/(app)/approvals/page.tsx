import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { loadPage } from "@/server/page";
import { listRequests } from "@/server/domain/approvals";
import { hasPermission } from "@/server/permissions/policy";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, PageHeader, SectionTitle, Table, td, th } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/labels";
import { Forbidden } from "@/components/forbidden";
import { formatDate, formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Approvals" };

type Row = Awaited<ReturnType<typeof listRequests>>[number];

function Rows({ rows, label, locale, timeZone }: { rows: Row[]; label: string; locale: string; timeZone: string }) {
  return (
    <Table label={label}>
      <thead><tr><th className={th}>Request</th><th className={th}>Policy</th><th className={th}>Requested by</th><th className={th}>Status</th><th className={th}>Submitted</th><th className={th}>Due</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="hover:bg-sunken/40">
            <td className={td}><Link href={`/approvals/${r.id}`} className="font-medium hover:text-forest">{r.title}</Link></td>
            <td className={td}>{r.policyName} <span className="text-faint">v{r.policyVersion}</span></td>
            <td className={td}>{r.requesterName}</td>
            <td className={td}><StatusBadge value={r.status} /></td>
            <td className={td}>{formatDate(r.createdAt, { locale, timeZone })}</td>
            <td className={td}>{r.status !== "PENDING" || !r.dueAt ? <span className="text-faint">—</span> : r.overdue ? <StatusBadge value="URGENT" label="Overdue" /> : formatDateTime(r.dueAt, { locale, timeZone })}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export default async function Approvals() {
  const page = await loadPage(null, (tx, a) => listRequests(tx, a));
  if (!page.allowed) return <Forbidden what="approvals" />;
  const { ctx, data } = page;
  const canRequest = hasPermission(ctx.role, "approvals.request");
  const canPolicies = hasPermission(ctx.role, "policies.read");
  const loc = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  const awaiting = data.filter((r) => r.actionable).sort((x, y) => (x.dueAt?.getTime() ?? Infinity) - (y.dueAt?.getTime() ?? Infinity));
  const mine = data.filter((r) => r.requestedBy === ctx.user.id);
  const others = data.filter((r) => !r.actionable && r.requestedBy !== ctx.user.id);
  return (
    <>
      <PageHeader
        title="Approvals"
        description="Consequential decisions, routed by your active policies. Every decision is recorded with its reason and the policy version that applied."
        actions={<div className="flex gap-2">
          <Link href="/approvals/delegations" className={buttonClass("ghost")}>Delegations</Link>
          {canPolicies && <Link href="/approvals/policies" className={buttonClass("secondary")}>Policies</Link>}
          {canRequest && <Link href="/approvals/new" className={buttonClass("primary")}>New request</Link>}
        </div>}
      />
      {data.length === 0 ? (
        <EmptyState icon={<CheckCircle2 className="size-6" />} title="Nothing awaiting approval" description={canRequest ? "Submit a request when a contract, settlement or disclosure needs sign-off under one of your policies." : "Requests that need your decision will appear here."} />
      ) : (
        <div className="flex flex-col gap-8">
          <section aria-labelledby="awaiting">
            <SectionTitle id="awaiting">Awaiting your decision ({awaiting.length})</SectionTitle>
            {awaiting.length ? <Rows rows={awaiting} label="Awaiting your decision" {...loc} /> : <p className="text-sm text-muted">Nothing needs your decision right now.</p>}
          </section>
          {mine.length > 0 && <section aria-labelledby="mine"><SectionTitle id="mine">Your requests</SectionTitle><Rows rows={mine} label="Your requests" {...loc} /></section>}
          {others.length > 0 && <section aria-labelledby="others"><SectionTitle id="others">Other requests you can see</SectionTitle><Rows rows={others} label="Other requests" {...loc} /></section>}
        </div>
      )}
    </>
  );
}
