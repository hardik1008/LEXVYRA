import type { Metadata } from "next";
import Link from "next/link";
import { Briefcase, Plus, Search } from "lucide-react";
import { loadPage } from "@/server/page";
import { listMatters, MATTER_STATUSES } from "@/server/domain/matters";
import { hasPermission } from "@/server/permissions/policy";
import { EmptyState, PageHeader, Table, td, th } from "@/components/ui/primitives";
import { buttonClass } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { ClassificationBadge, StatusBadge } from "@/components/labels";
import { Forbidden } from "@/components/forbidden";
import { formatDate, humanize } from "@/lib/format";

export const metadata: Metadata = { title: "Matters" };

export default async function MattersPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; mine?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 100);
  const page = await loadPage("matters.read", (tx, a) => listMatters(tx, a, { q, status: sp.status, mine: sp.mine === "1" }));
  if (!page.allowed) return <Forbidden what="matters" />;
  const { ctx, data } = page;
  const canCreate = hasPermission(ctx.role, "matters.create");
  const filtered = Boolean(q || sp.status || sp.mine);

  return (
    <>
      <PageHeader
        title="Matters"
        description="Legal work your role and participation allow you to see. Restricted matters are visible only to their participants."
        actions={canCreate && <Link href="/matters/new" className={buttonClass()}><Plus className="size-4" aria-hidden />New matter</Link>}
      />
      <form className="flex flex-wrap items-end gap-3 mb-5" role="search">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
          <Input name="q" defaultValue={q} placeholder="Search title, reference or counterparty" aria-label="Search matters" className="pl-9" />
        </div>
        <Select name="status" defaultValue={sp.status ?? ""} aria-label="Status" className="w-40">
          <option value="">All statuses</option>
          {MATTER_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </Select>
        <label className="flex items-center gap-2 text-[13px] text-ink-2 h-9">
          <input type="checkbox" name="mine" value="1" defaultChecked={sp.mine === "1"} className="accent-forest" /> Only mine
        </label>
        <button className={buttonClass("secondary")}>Apply</button>
        {filtered && <Link href="/matters" className={buttonClass("ghost")}>Clear</Link>}
      </form>
      {data.length === 0 ? (
        <EmptyState
          icon={<Briefcase className="size-6" />}
          title={filtered ? "No matters match these filters" : "No matters yet"}
          description={filtered ? "Try a different search." : "Open a matter to track a contract negotiation, dispute, regulatory question or any piece of legal work."}
          action={!filtered && canCreate ? <Link href="/matters/new" className={buttonClass()}>Open the first matter</Link> : undefined}
        />
      ) : (
        <Table label="Matters">
          <thead>
            <tr><th className={th}>Matter</th><th className={th}>Type</th><th className={th}>Status</th><th className={th}>Confidentiality</th><th className={th}>Due</th></tr>
          </thead>
          <tbody>
            {data.map((m) => (
              <tr key={m.id} className="hover:bg-sunken/40">
                <td className={td}>
                  <Link href={`/matters/${m.id}`} className="font-medium text-ink hover:text-forest">{m.title}</Link>
                  <div className="text-xs text-muted mt-0.5 font-mono">{m.reference}{m.counterparty ? <span className="font-sans"> · {m.counterparty}</span> : null}</div>
                </td>
                <td className={td}>{m.matterType}</td>
                <td className={td}><div className="flex flex-col items-start gap-1"><StatusBadge value={m.status} />{(m.priority === "HIGH" || m.priority === "URGENT") && <StatusBadge value={m.priority} />}</div></td>
                <td className={td}><ClassificationBadge value={m.classification} /></td>
                <td className={`${td} whitespace-nowrap`}>{formatDate(m.dueDate, { locale: ctx.org.defaultLocale })}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
