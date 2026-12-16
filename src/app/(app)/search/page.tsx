import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { loadPage } from "@/server/page";
import { searchAll } from "@/server/domain/search";
import { Card, EmptyState, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { ClassificationBadge, StatusBadge } from "@/components/labels";
import { Input } from "@/components/ui/field";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Search" };

function excerpt(text: string, q: string, radius = 140) {
  const terms = q.toLowerCase().split(/\s+/).filter((t) => t.length > 1);
  const lower = text.toLowerCase();
  const at = Math.max(0, Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0), text.length));
  const start = Math.max(0, at - radius);
  return `${start > 0 ? "…" : ""}${text.slice(start, at + radius * 2).trim()}${at + radius * 2 < text.length ? "…" : ""}`;
}

function Group({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  if (!count) return null;
  return <section><SectionTitle>{title} ({count})</SectionTitle><Card className="divide-y divide-line">{children}</Card></section>;
}
const row = "block px-4 py-3 hover:bg-sunken/40";

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const page = await loadPage(null, (tx, a) => searchAll(tx, a, q));
  if (!page.allowed) return null;
  const r = page.data;
  const total = r.matters.length + r.documents.length + r.passages.length + r.knowledge.length + r.entities.length + r.obligations.length;
  return (
    <>
      <PageHeader title="Search" description="Matters, documents and their text, knowledge, entities and obligations you have access to." />
      <form role="search" action="/search" className="flex gap-2 max-w-2xl mb-8">
        <Input name="q" type="search" defaultValue={q} placeholder="Search by name, reference or words in a document" aria-label="Search" maxLength={200} autoFocus />
        <button type="submit" className={buttonClass("primary")}><Search className="size-4" aria-hidden />Search</button>
      </form>
      {r.query.length < 2 ? null : total === 0 ? (
        <EmptyState icon={<Search className="size-6" />} title="No results" description="Nothing you can access matches. Document text is searchable once it has been extracted." />
      ) : (
        <div className="flex flex-col gap-8 max-w-3xl">
          <Group title="Matters" count={r.matters.length}>
            {r.matters.map((m) => <Link key={m.id} href={`/matters/${m.id}`} className={row}><span className="font-mono text-xs text-muted mr-2">{m.reference}</span><span className="font-medium">{m.title}</span> <StatusBadge value={m.status} /></Link>)}
          </Group>
          <Group title="Documents" count={r.documents.length}>
            {r.documents.map((d) => <Link key={d.id} href={`/vault/${d.id}`} className={`${row} flex items-center gap-2`}><span className="font-medium">{d.title}</span><span className="text-xs text-muted">{d.documentType}</span><ClassificationBadge value={d.classification as never} /></Link>)}
          </Group>
          <Group title="In document text" count={r.passages.length}>
            {r.passages.map((p) => (
              <Link key={p.passageId} href={`/vault/${p.documentId}#P${p.ordinal}`} className={row}>
                <p className="text-xs text-muted mb-0.5">{p.documentTitle} · P{p.ordinal}{p.page ? ` · page ${p.page}` : ""}{p.clauseRef ? ` · clause ${p.clauseRef}` : ""}</p>
                <p className="text-[13.5px] text-ink-2">{excerpt(p.text, r.query)}</p>
              </Link>
            ))}
          </Group>
          <Group title="Knowledge" count={r.knowledge.length}>
            {r.knowledge.map((k) => <Link key={k.id} href="/knowledge" className={row}><p className="font-medium text-[13.5px]">{k.subject} <StatusBadge value={k.status} /></p><p className="text-[13.5px] text-ink-2">{excerpt(k.statement, r.query)}</p></Link>)}
          </Group>
          <Group title="Entities" count={r.entities.length}>
            {r.entities.map((e) => <Link key={e.id} href={`/entities/${e.id}`} className={row}><span className="font-medium">{e.name}</span> <span className="text-xs text-muted">{e.jurisdiction}</span></Link>)}
          </Group>
          <Group title="Obligations" count={r.obligations.length}>
            {r.obligations.map((o) => <Link key={o.id} href="/obligations" className={row}><span className="font-medium">{o.title}</span> <span className="text-xs text-muted">due {o.dueDate}</span> <StatusBadge value={o.status} /></Link>)}
          </Group>
        </div>
      )}
    </>
  );
}
