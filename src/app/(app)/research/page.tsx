import type { Metadata } from "next";
import { Globe2 } from "lucide-react";
import { asc } from "drizzle-orm";
import { loadPage } from "@/server/page";
import { jurisdictionPacks, jurisdictions } from "@/server/db/schema";
import { Badge, Card, EmptyState, Notice, PageHeader, SectionTitle, Table, td, th } from "@/components/ui/primitives";
import { Forbidden } from "@/components/forbidden";
import { formatDate, humanize } from "@/lib/format";

export const metadata: Metadata = { title: "Jurisdictions" };

export default async function Research({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim().toLowerCase().slice(0, 60);
  const page = await loadPage(null, async (tx) => ({
    packs: await tx.select().from(jurisdictionPacks).orderBy(asc(jurisdictionPacks.jurisdictionCode)),
    all: await tx.select().from(jurisdictions).orderBy(asc(jurisdictions.name)),
  }));
  if (!page.allowed) return <Forbidden what="jurisdictions" />;
  const { ctx, data } = page;
  const validated = data.packs.filter((p) => p.status === "VALIDATED");
  const shown = q ? data.all.filter((j) => j.name.toLowerCase().includes(q) || j.code.toLowerCase() === q) : data.all;
  const loc = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  return (
    <>
      <PageHeader title="Jurisdictions" description="Legal coverage in LEXVYRA is explicit. A jurisdiction is supported for a workflow only once a pack has been reviewed by a qualified lawyer and validated." />
      <div className="mb-8">
        <Notice tone="warning" title={`${validated.length} validated jurisdiction pack${validated.length === 1 ? "" : "s"}`}>
          {validated.length === 0
            ? "No jurisdiction has validated legal coverage in this deployment. VYRA will not state what the law requires anywhere; it answers only from your organisation's own records."
            : "Only the workflows listed in a validated pack use jurisdiction-specific content. Everything else is treated as unsupported."}
        </Notice>
      </div>
      <section className="mb-10" aria-labelledby="packs">
        <SectionTitle id="packs">Jurisdiction packs</SectionTitle>
        {data.packs.length === 0 ? (
          <EmptyState icon={<Globe2 className="size-6" />} title="No packs installed" description="Packs are published by LEXVYRA's legal content team after qualified review. None have been published yet." />
        ) : (
          <Table label="Jurisdiction packs">
            <thead><tr><th className={th}>Jurisdiction</th><th className={th}>Domain</th><th className={th}>Status</th><th className={th}>Workflows</th><th className={th}>Last verified</th></tr></thead>
            <tbody>{data.packs.map((p) => (
              <tr key={p.id}><td className={td}>{p.title} <span className="text-faint">{p.jurisdictionCode}</span></td><td className={td}>{p.legalDomain}</td><td className={td}><Badge tone={p.status === "VALIDATED" ? "forest" : "neutral"}>{humanize(p.status)}</Badge></td><td className={td}>{p.permittedWorkflows.join(", ") || "—"}</td><td className={td}>{p.lastVerifiedAt ? `${formatDate(p.lastVerifiedAt, loc)} · ${p.reviewerName ?? ""}` : "—"}</td></tr>
            ))}</tbody>
          </Table>
        )}
      </section>
      <section aria-labelledby="registry">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
          <SectionTitle id="registry">Registry ({data.all.length})</SectionTitle>
          <form role="search" className="flex gap-2"><label htmlFor="jq" className="sr-only">Search jurisdictions</label><input id="jq" name="q" defaultValue={q} placeholder="Search by name or code" className="h-9 rounded-md border border-line bg-surface px-3 text-[13.5px] w-60" /></form>
        </div>
        <p className="text-[13px] text-muted mb-3">ISO 3166-1 countries plus the European Union, used to record where entities are registered and which law governs a matter. Listing here does not mean legal coverage.</p>
        <Card className="p-0 overflow-hidden">
          <ul className="grid sm:grid-cols-2 lg:grid-cols-3 text-[13.5px]">
            {shown.map((j) => {
              const packs = data.packs.filter((p) => p.jurisdictionCode === j.code && p.status === "VALIDATED").length;
              return <li key={j.code} className="flex items-center justify-between gap-2 px-4 py-2 border-b border-line"><span>{j.name}</span><span className="flex items-center gap-2"><span className="font-mono text-xs text-faint">{j.code}</span>{packs > 0 ? <Badge tone="forest">{packs} pack</Badge> : <span className="text-xs text-faint">Not covered</span>}</span></li>;
            })}
          </ul>
          {shown.length === 0 && <p className="p-4 text-sm text-muted">No jurisdiction matches “{q}”.</p>}
        </Card>
      </section>
    </>
  );
}
