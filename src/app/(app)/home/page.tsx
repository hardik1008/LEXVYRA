import type { Metadata } from "next";
import Link from "next/link";
import { loadPage } from "@/server/page";
import { homeData, setupChecklist } from "@/server/domain/dashboard";
import { hasPermission } from "@/server/permissions/policy";
import { Card, SectionTitle } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/labels";
import { SetupChecklist } from "@/components/setup-checklist";
import { daysUntil, formatDate, formatDateTime, humanize } from "@/lib/format";

export const metadata: Metadata = { title: "Home" };

function greeting(tz: string) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(new Date()));
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function List({ empty, children }: { empty: string; children: React.ReactNode[] }) {
  if (children.length === 0) return <p className="text-[13px] text-muted px-1 py-2">{empty}</p>;
  return <Card className="divide-y divide-line">{children}</Card>;
}

export default async function Home() {
  const page = await loadPage(null, async (tx, a, ctx) => ({
    home: await homeData(tx, a),
    setup: hasPermission(ctx.role, "org.manage") ? await setupChecklist(tx, a) : null,
  }));
  if (!page.allowed) return null;
  const { ctx, data } = page;
  const { home, setup } = data;
  const fmt = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  const today = new Intl.DateTimeFormat(ctx.org.defaultLocale, { weekday: "long", day: "numeric", month: "long", timeZone: ctx.org.defaultTimezone }).format(new Date());

  return (
    <>
      <header className="mb-10">
        <p className="text-xs uppercase tracking-[0.1em] text-muted mb-2">{today} · {ctx.org.name}</p>
        <h1 className="text-[30px]">{greeting(ctx.org.defaultTimezone)}, {ctx.user.name.split(" ")[0]}.</h1>
      </header>

      {setup && !setup.completedAt && (
        <div className="mb-10 max-w-2xl">
          <SetupChecklist steps={setup.steps} />
          <p className="text-xs text-muted mt-2"><Link href="/onboarding" className="underline hover:text-ink">Review what is configured and what isn&rsquo;t</Link></p>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-x-8 gap-y-10">
        <section aria-labelledby="h-approvals">
          <SectionTitle id="h-approvals" action={<Link href="/approvals" className="text-[13px] text-forest hover:underline">All approvals</Link>}>Awaiting your decision</SectionTitle>
          <List empty="Nothing is waiting for your approval.">
            {home.awaitingMe.map((r) => (
              <Link key={r.id} href={`/approvals/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-sunken/40">
                <span className="min-w-0"><span className="block truncate font-medium">{r.title}</span><span className="text-xs text-muted">{r.policyName} · from {r.requesterName}</span></span>
                <StatusBadge value="PENDING" label="Needs decision" />
              </Link>
            ))}
          </List>
        </section>
        <section aria-labelledby="h-tasks">
          <SectionTitle id="h-tasks">Your tasks</SectionTitle>
          <List empty="No open tasks are assigned to you.">
            {home.myTasks.map((t) => {
              const d = t.dueDate ? daysUntil(t.dueDate) : null;
              return (
                <Link key={t.id} href={`/matters/${t.matterId}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-sunken/40">
                  <span className="min-w-0"><span className="block truncate">{t.title}</span><span className="text-xs text-muted font-mono">{t.reference}</span></span>
                  {t.dueDate && <span className={`text-xs whitespace-nowrap ${d! < 0 ? "text-danger font-medium" : "text-muted"}`}>{d! < 0 ? "Overdue" : formatDate(t.dueDate, fmt)}</span>}
                </Link>
              );
            })}
          </List>
        </section>
        <section aria-labelledby="h-obl">
          <SectionTitle id="h-obl" action={<Link href="/obligations" className="text-[13px] text-forest hover:underline">Calendar</Link>}>Due in the next 30 days</SectionTitle>
          <List empty="No obligations fall due in the next 30 days.">
            {home.obligationsDue.map((o) => {
              const d = daysUntil(o.dueDate);
              return (
                <Link key={o.id} href="/obligations" className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-sunken/40">
                  <span className="min-w-0"><span className="block truncate">{o.title}</span><span className="text-xs text-muted">{humanize(o.obligationType)}</span></span>
                  <span className={`text-xs whitespace-nowrap ${d < 0 ? "text-danger font-medium" : d <= 7 ? "text-warning font-medium" : "text-muted"}`}>
                    {d < 0 ? `${-d} days overdue` : d === 0 ? "Today" : `in ${d} days`}
                  </span>
                </Link>
              );
            })}
          </List>
        </section>
        <section aria-labelledby="h-matters">
          <SectionTitle id="h-matters" action={<Link href="/matters?mine=1" className="text-[13px] text-forest hover:underline">All my matters</Link>}>Your active matters</SectionTitle>
          <List empty="You are not participating in any active matters.">
            {home.myMatters.map((m) => (
              <Link key={m.id} href={`/matters/${m.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-sunken/40">
                <span className="min-w-0"><span className="block truncate font-medium">{m.title}</span><span className="text-xs text-muted font-mono">{m.reference}</span></span>
                <StatusBadge value={m.status} />
              </Link>
            ))}
          </List>
        </section>
        <section aria-labelledby="h-activity" className="md:col-span-2">
          <SectionTitle id="h-activity">Recent activity</SectionTitle>
          {home.activity.length === 0 ? (
            <p className="text-[13px] text-muted">Activity on matters you can access will appear here.</p>
          ) : (
            <ol className="flex flex-col gap-3 border-l border-line pl-4">
              {home.activity.map((e) => (
                <li key={e.id} className="text-[13.5px]">
                  <Link href={`/matters/${e.matterId}`} className="hover:text-forest"><span className="font-mono text-xs text-muted mr-2">{e.reference}</span>{e.summary}</Link>
                  <p className="text-xs text-faint">{formatDateTime(e.createdAt, fmt)}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}
