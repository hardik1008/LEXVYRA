import type { Metadata } from "next";
import Link from "next/link";
import { Library } from "lucide-react";
import { loadPage } from "@/server/page";
import { listMemory, listOpenConflicts } from "@/server/domain/memory";
import { hasPermission } from "@/server/permissions/policy";
import { Badge, Card, EmptyState, Notice, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { ClassificationBadge, StatusBadge } from "@/components/labels";
import { Forbidden } from "@/components/forbidden";
import { formatDate, humanize } from "@/lib/format";
import { NewMemory, ResolveForm, SupersedeForm, VerifyButton } from "./knowledge-forms";

export const metadata: Metadata = { title: "Knowledge" };

export default async function Knowledge({ searchParams }: { searchParams: Promise<{ history?: string }> }) {
  const history = (await searchParams).history === "1";
  const page = await loadPage("memory.read", async (tx, a) => ({ records: await listMemory(tx, a, { includeHistory: history }), conflicts: await listOpenConflicts(tx, a) }));
  if (!page.allowed) return <Forbidden what="company knowledge" />;
  const { ctx, data } = page;
  const canWrite = hasPermission(ctx.role, "memory.write");
  const canVerify = hasPermission(ctx.role, "memory.verify");
  const loc = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  const groups = new Map<string, typeof data.records>();
  for (const r of data.records) groups.set(r.subjectKey, [...(groups.get(r.subjectKey) ?? []), r]);
  return (
    <>
      <PageHeader title="Knowledge" description="Facts and preferences about your organisation, each with its source. VYRA answers only from records you can see here, and cites them."
        actions={canWrite && <NewMemory />} />
      {data.conflicts.length > 0 && (
        <section className="mb-8" aria-labelledby="conflicts">
          <SectionTitle id="conflicts">Open conflicts ({data.conflicts.length})</SectionTitle>
          <div className="flex flex-col gap-4">
            {data.conflicts.map((c) => (
              <Card key={c.id} className="p-5 border-warning/30">
                <p className="text-[14px] font-medium mb-3">{c.subjectKey}</p>
                {canVerify ? (
                  <ResolveForm conflictId={c.id} records={c.records.map((r) => ({ id: r.id, statement: r.statement, meta: `${humanize(r.provenance)}${r.sourceReference ? ` · ${r.sourceReference}` : ""} · ${formatDate(r.createdAt, loc)}` }))} />
                ) : (
                  <><ul className="flex flex-col gap-2 text-[14px]">{c.records.map((r) => <li key={r.id} className="rounded-md border border-line p-3">{r.statement}</li>)}</ul><p className="text-xs text-muted mt-2">A lawyer or legal administrator must resolve this.</p></>
                )}
              </Card>
            ))}
          </div>
        </section>
      )}
      <div className="flex items-center justify-between mb-3">
        <SectionTitle>Records</SectionTitle>
        <Link href={history ? "/knowledge" : "/knowledge?history=1"} className="text-[13px] text-forest hover:underline">{history ? "Hide history" : "Show superseded history"}</Link>
      </div>
      {data.records.length === 0 ? (
        <EmptyState icon={<Library className="size-6" />} title="No knowledge recorded" description={canWrite ? "Start with the facts your team is asked most often: fiscal year end, signing authority, governing law preferences." : "Nothing has been recorded that you can see."} />
      ) : (
        <div className="flex flex-col gap-3">
          {[...groups.entries()].map(([subject, recs]) => (
            <Card key={subject} className="p-0 overflow-hidden">
              <div className="px-5 py-2.5 border-b border-line bg-sunken/40 text-[13px] font-medium">{subject}</div>
              <ul>
                {recs.map((r) => (
                  <li key={r.id} className="px-5 py-4 border-b border-line last:border-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <p className={`text-[14.5px] max-w-2xl whitespace-pre-wrap ${r.status === "SUPERSEDED" ? "text-muted line-through decoration-faint" : ""}`}>{r.statement}</p>
                      <div className="flex items-center gap-2">
                        {canVerify && r.status === "UNVERIFIED" && r.createdBy !== ctx.user.id && <VerifyButton id={r.id} />}
                        {canWrite && (r.status === "UNVERIFIED" || r.status === "VERIFIED") && <SupersedeForm recordId={r.id} />}
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                      <StatusBadge value={r.status} />
                      <Badge>{humanize(r.kind)}</Badge>
                      <ClassificationBadge value={r.classification} />
                      <span>{humanize(r.provenance)} by {r.authorName} · {formatDate(r.createdAt, loc)}</span>
                      {r.verifierName && <span>· verified by {r.verifierName}</span>}
                      {r.sourceReference && <span>· Source: {r.sourceReference}</span>}
                      {r.effectiveDate && <span>· Effective {formatDate(r.effectiveDate, loc)}</span>}
                    </div>
                    {r.sourcePassage && <blockquote className="mt-2 border-l-2 border-line pl-3 text-[13px] text-muted">{r.sourcePassage}</blockquote>}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
      <div className="mt-8"><Notice>Verified means a second person checked the statement against its source. It is not a legal opinion.</Notice></div>
    </>
  );
}
