import type { Metadata } from "next";
import Link from "next/link";
import { loadPage } from "@/server/page";
import { getExecution } from "@/server/domain/vyra";
import { hasPermission } from "@/server/permissions/policy";
import { Badge, Card, DefinitionList, Notice, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/labels";
import { Forbidden } from "@/components/forbidden";
import { formatDateTime, humanize } from "@/lib/format";
import { ReviewButton } from "../vyra-forms";

export const metadata: Metadata = { title: "VYRA answer" };

const VALIDATION: Record<string, { tone: "forest" | "warning" | "danger"; text: string }> = {
  VALID: { tone: "forest", text: "Every citation refers to a record that was supplied." },
  NO_CITATIONS: { tone: "warning", text: "The answer cites no records. Any statement in it is unsupported by your organisation's data." },
  UNKNOWN_CITATIONS: { tone: "danger", text: "The answer cites references that were not supplied. Do not rely on it." },
};

/** Render answer text with [K1] references as anchors to the context list. Plain text only — never HTML from the model. */
function Answer({ text }: { text: string }) {
  const parts = text.split(/(\[K\d{1,3}\])/g);
  return (
    <div className="whitespace-pre-wrap text-[15px] leading-7">
      {parts.map((p, i) => {
        const m = /^\[(K\d{1,3})\]$/.exec(p);
        return m ? <a key={i} href={`#${m[1]}`} className="text-forest font-medium text-[12px] align-super no-underline hover:underline">{m[1]}</a> : <span key={i}>{p}</span>;
      })}
    </div>
  );
}

export default async function Execution({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await loadPage("vyra.use", (tx, a) => getExecution(tx, a, id));
  if (!page.allowed) return <Forbidden what="VYRA" />;
  const { ctx, data } = page;
  const e = data.execution;
  const loc = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  const cited = new Set((e.citedRefs ?? []).map((c) => c.split(":")[0]));
  const v = e.validation ? VALIDATION[e.validation] : null;
  return (
    <>
      <PageHeader eyebrow={<Link href="/vyra" className="hover:text-ink">VYRA</Link>} title={e.question}
        description={<span className="inline-flex items-center gap-2"><StatusBadge value={e.status} />{formatDateTime(e.createdAt, loc)}</span>}
        actions={e.status === "AWAITING_REVIEW" && hasPermission(ctx.role, "memory.verify") ? <ReviewButton id={e.id} /> : undefined} />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-6 min-w-0">
          {e.status === "BLOCKED" && <Notice tone="warning" title="No answer generated">No AI provider is configured for this deployment, so no model was called. The records below are the ones that matched your question; read them directly.</Notice>}
          {e.status === "FAILED" && <Notice tone="danger" title="The AI provider did not return an answer">Error: {humanize(e.errorCode ?? "UNAVAILABLE")}. Nothing was invented in its place. Try again later.</Notice>}
          {e.answer && (
            <Card className="p-6">
              <div className="flex items-center justify-between mb-3"><SectionTitle>Draft answer</SectionTitle>{e.reviewStatus === "REVIEWED" ? <Badge tone="forest">Reviewed</Badge> : <Badge tone="warning">Not yet reviewed</Badge>}</div>
              <Answer text={e.answer} />
              {v && <div className="mt-5"><Notice tone={v.tone}>{v.text}</Notice></div>}
              <p className="mt-4 text-xs text-muted">AI-generated from your records. Not legal advice. Verify against the cited sources before relying on it.</p>
            </Card>
          )}
          <Card className="p-6">
            <SectionTitle>Records supplied as context ({data.records.length})</SectionTitle>
            {data.records.length === 0 ? <p className="text-sm text-muted">None of the records you can see matched this question. Add the relevant facts under <Link href="/knowledge" className="text-forest hover:underline">Knowledge</Link>, or upload the source documents to the <Link href="/vault" className="text-forest hover:underline">Vault</Link>.</p> : (
              <ol className="flex flex-col gap-3">
                {data.records.map((r) => (
                  <li key={r.ref} id={r.ref} className={`rounded-md border p-3 scroll-mt-20 ${cited.has(r.ref) ? "border-forest-100 bg-forest-50/40" : "border-line"}`}>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted mb-1"><span className="font-mono text-ink-2">{r.ref}</span><Badge>{humanize(r.type)}</Badge>{r.record && <StatusBadge value={r.record.status} />}{cited.has(r.ref) && <Badge tone="forest">Cited</Badge>}</div>
                    {r.record ? (
                      <Link href={r.record.href} className="block hover:text-forest"><span className="font-medium text-[13.5px]">{r.record.subject}</span>{r.record.statement && <span className="block text-[14px] text-ink-2">{r.record.statement}</span>}</Link>
                    ) : <p className="text-[13px] text-muted italic">This record is no longer available to you.</p>}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
        <aside>
          <Card className="p-5">
            <SectionTitle>Execution record</SectionTitle>
            <DefinitionList items={[
              { label: "Workflow", value: e.workflow === "company_knowledge_qa" ? "Company knowledge Q&A" : e.workflow },
              { label: "Prompt version", value: <span className="font-mono text-xs">{e.promptVersion}</span> },
              { label: "Provider", value: e.provider ?? "None" },
              { label: "Model", value: e.model ?? "—" },
              { label: "Tokens", value: e.inputTokens != null ? `${e.inputTokens} in · ${e.outputTokens} out` : "—" },
              { label: "Latency", value: e.latencyMs != null ? `${(e.latencyMs / 1000).toFixed(1)} s` : "—" },
              { label: "Completed", value: formatDateTime(e.completedAt, loc) || "—" },
            ]} />
          </Card>
        </aside>
      </div>
    </>
  );
}
