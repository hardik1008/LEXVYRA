import type { Metadata } from "next";
import Link from "next/link";
import { loadPage } from "@/server/page";
import { listDelegations, memberDirectory } from "@/server/domain/approvals";
import { Card, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { Forbidden } from "@/components/forbidden";
import { formatDate } from "@/lib/format";
import { DelegationForm, RevokeDelegation } from "./delegation-forms";

export const metadata: Metadata = { title: "Approval delegations" };

export default async function Delegations() {
  const page = await loadPage("approvals.read", async (tx, a) => ({
    ...(await listDelegations(tx, a)),
    members: (await memberDirectory(tx, a)).filter((m) => m.userId !== a.userId && m.role !== "EXTERNAL_COUNSEL" && m.role !== "VIEWER"),
  }));
  if (!page.allowed) return <Forbidden what="approval delegations" />;
  const { ctx, data } = page;
  const loc = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: ctx.org.defaultTimezone }).format(new Date());
  const canDelegate = ctx.role !== "VIEWER" && ctx.role !== "EXTERNAL_COUNSEL";
  const range = (d: { startsAt: Date; endsAt: Date }) => `${formatDate(d.startsAt, loc)} – ${formatDate(new Date(d.endsAt.getTime() - 1), loc)}`;
  return (
    <>
      <PageHeader eyebrow={<Link href="/approvals" className="hover:text-ink">Approvals</Link>} title="Delegations"
        description="Hand your approval authority to a colleague while you are away. The delegate decides in their own name, on your behalf; one person can never fill two approver places on the same request." />
      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-8 min-w-0">
          <section aria-labelledby="given">
            <SectionTitle id="given">You delegated</SectionTitle>
            {data.given.length === 0 ? <p className="text-sm text-muted">No active or upcoming delegations.</p> : (
              <Card className="divide-y divide-line">
                {data.given.map((d) => (
                  <div key={d.id} className="px-4 py-3 flex items-start justify-between gap-3">
                    <div><p className="font-medium text-[14px]">{d.delegateName}</p><p className="text-xs text-muted">{range(d)}{d.reason ? ` · ${d.reason}` : ""}</p></div>
                    <RevokeDelegation id={d.id} label="Revoke delegation" />
                  </div>
                ))}
              </Card>
            )}
          </section>
          <section aria-labelledby="received">
            <SectionTitle id="received">Delegated to you</SectionTitle>
            {data.received.length === 0 ? <p className="text-sm text-muted">Nobody has delegated approvals to you.</p> : (
              <Card className="divide-y divide-line">
                {data.received.map((d) => (
                  <div key={d.id} className="px-4 py-3 flex items-start justify-between gap-3">
                    <div><p className="font-medium text-[14px]">{d.delegatorName}</p><p className="text-xs text-muted">{range(d)}{d.reason ? ` · ${d.reason}` : ""}</p></div>
                    <RevokeDelegation id={d.id} label="Decline delegation" />
                  </div>
                ))}
              </Card>
            )}
          </section>
        </div>
        {canDelegate && (
          <aside>
            <Card className="p-5">
              <SectionTitle>New delegation</SectionTitle>
              {data.members.length ? <DelegationForm members={data.members} today={today} /> : <p className="text-sm text-muted">Invite colleagues before delegating.</p>}
            </Card>
          </aside>
        )}
      </div>
    </>
  );
}
