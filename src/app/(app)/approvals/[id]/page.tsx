import type { Metadata } from "next";
import Link from "next/link";
import { loadPage } from "@/server/page";
import { getRequestDetail } from "@/server/domain/approvals";
import { describeCondition, FACTS, type FactKey } from "@/server/domain/policy-engine";
import { Card, DefinitionList, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/labels";
import { Forbidden } from "@/components/forbidden";
import { formatDateTime, humanize } from "@/lib/format";
import { CancelRequest, DecisionForm } from "../request-form";

export const metadata: Metadata = { title: "Approval request" };

function factValue(k: string, v: unknown, currency: string) {
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (k === "contract_value" && typeof v === "number") return `${currency} ${v.toLocaleString("en")}`;
  if (k === "classification" && typeof v === "string") return humanize(v);
  return String(v);
}

export default async function RequestDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await loadPage(null, (tx, a) => getRequestDetail(tx, a, id));
  if (!page.allowed) return <Forbidden what="this request" />;
  const { ctx, data } = page;
  const { request: r, decisions, namedApprovers, matter } = data;
  const loc = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  const cur = ctx.org.defaultCurrency;
  const facts = Object.entries(r.facts);
  const nameOf = (uid: string) => namedApprovers.find((n) => n.id === uid)?.name ?? "A named member";
  return (
    <>
      <PageHeader eyebrow={<Link href="/approvals" className="hover:text-ink">Approvals</Link>} title={r.title}
        description={<span className="inline-flex flex-wrap items-center gap-2"><StatusBadge value={r.status} /> Requested by {r.requesterName} · {formatDateTime(r.createdAt, loc)}{r.dueAt && r.status === "PENDING" && <>{" · "}{r.overdue ? <StatusBadge value="URGENT" label={`Overdue since ${formatDateTime(r.dueAt, loc)}`} /> : <>Decision due {formatDateTime(r.dueAt, loc)}</>}</>}</span>}
        actions={r.status === "PENDING" && r.requestedBy === ctx.user.id ? <CancelRequest requestId={r.id} /> : undefined} />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-6 min-w-0">
          {r.summary && <Card className="p-5"><SectionTitle>Summary</SectionTitle><p className="whitespace-pre-wrap text-[14px]">{r.summary}</p></Card>}
          <Card className="p-5">
            <SectionTitle>Stated facts</SectionTitle>
            {facts.length ? (
              <DefinitionList items={facts.map(([k, v]) => ({ label: FACTS[k as FactKey]?.label ?? k, value: factValue(k, v, cur) }))} />
            ) : <p className="text-sm text-muted">No facts were stated; the policy has no conditions.</p>}
          </Card>
          <Card className="p-5">
            <SectionTitle>Decisions</SectionTitle>
            {decisions.length === 0 ? <p className="text-sm text-muted">No decisions recorded yet.</p> : (
              <ol className="flex flex-col gap-4">
                {decisions.map((d) => (
                  <li key={d.id} className="border-l-2 border-line pl-4">
                    <div className="flex flex-wrap items-center gap-2 text-[13px]"><StatusBadge value={d.decision === "APPROVE" ? "APPROVED" : "REJECTED"} /> <span className="font-medium">{d.name}</span>{d.onBehalfOfName && <span className="text-ink-2">on behalf of {d.onBehalfOfName}</span>}<span className="text-muted">as {humanize(d.approverRole)} · {formatDateTime(d.createdAt, loc)}</span></div>
                    <p className="mt-1 text-[14px] whitespace-pre-wrap">{d.reason}</p>
                  </li>
                ))}
              </ol>
            )}
          </Card>
          {r.actionable && (
            <Card className="p-5 border-forest-100">
              <SectionTitle>Your decision</SectionTitle>
              <DecisionForm requestId={r.id} actAs={r.actAs} />
            </Card>
          )}
        </div>
        <aside className="flex flex-col gap-6">
          <Card className="p-5">
            <SectionTitle>Policy applied</SectionTitle>
            <p className="text-[14px] font-medium">{r.policyName} <span className="text-faint font-normal">v{r.policyVersion}</span></p>
            <p className="text-xs text-muted mt-1">Requirements are frozen at submission; later policy changes do not affect this request.</p>
            <h3 className="text-xs uppercase tracking-[0.06em] text-muted mt-4 mb-1.5">Conditions</h3>
            {r.definition.conditions.length ? <ul className="text-[13px] list-disc pl-4">{r.definition.conditions.map((c, i) => <li key={i}>{describeCondition(c, cur)}</li>)}</ul> : <p className="text-[13px]">Always applies</p>}
            <h3 className="text-xs uppercase tracking-[0.06em] text-muted mt-4 mb-1.5">Required approvers</h3>
            <ul className="text-[13px] list-disc pl-4">
              {r.definition.approvers.map((x, i) => <li key={i}>{x.kind === "role" ? `${x.count} × ${humanize(x.role)}` : nameOf(x.userId)}</li>)}
            </ul>
            {r.definition.slaHours && <p className="text-[13px] mt-3">Deadline: {r.definition.slaHours} hours{r.definition.escalateToRole ? `, then ${humanize(r.definition.escalateToRole).toLowerCase()}s are notified` : ", then pending approvers are reminded"}.{r.escalatedAt ? ` Escalated ${formatDateTime(r.escalatedAt, loc)}.` : ""}</p>}
            <p className="text-xs text-muted mt-3">{r.approvals} approval(s) recorded. Any rejection rejects the request.</p>
          </Card>
          {matter && <Card className="p-5"><SectionTitle>Matter</SectionTitle><Link href={`/matters/${matter.id}`} className="text-[14px] hover:text-forest"><span className="text-muted">{matter.reference}</span> {matter.title}</Link></Card>}
        </aside>
      </div>
    </>
  );
}
