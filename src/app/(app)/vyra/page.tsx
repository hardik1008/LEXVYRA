import type { Metadata } from "next";
import Link from "next/link";
import { loadPage } from "@/server/page";
import { listExecutions } from "@/server/domain/vyra";
import { aiReadiness } from "@/server/ai/registry";
import { Card, Notice, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/labels";
import { Forbidden } from "@/components/forbidden";
import { formatDateTime } from "@/lib/format";
import { AskForm } from "./vyra-forms";

export const metadata: Metadata = { title: "VYRA" };

export default async function Vyra() {
  const page = await loadPage("vyra.use", (tx, a) => listExecutions(tx, a));
  if (!page.allowed) return <Forbidden what="VYRA" />;
  const { ctx, data } = page;
  const ai = aiReadiness();
  const loc = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  return (
    <>
      <PageHeader eyebrow="Assistant" title="VYRA" description="Ask about your organisation. Answers are grounded in your verified knowledge, entities and company profile, cited, and held for human review." />
      {!ai.ready && <div className="mb-6"><Notice tone="warning" title="AI answers are not enabled">{ai.reason} Questions are still recorded and matched against your records; no answer is generated.</Notice></div>}
      <Card className="p-5 mb-8"><AskForm ready={ai.ready} /></Card>
      <SectionTitle>Your recent questions</SectionTitle>
      {data.length === 0 ? <p className="text-sm text-muted">You have not asked anything yet. Your history is private to you.</p> : (
        <ul className="flex flex-col divide-y divide-line border border-line rounded-lg bg-surface">
          {data.map((e) => (
            <li key={e.id}>
              <Link href={`/vyra/${e.id}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-sunken/40">
                <span className="truncate text-[14px]">{e.question}</span>
                <span className="flex items-center gap-3 shrink-0"><StatusBadge value={e.status} /><span className="text-xs text-muted">{formatDateTime(e.createdAt, loc)}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
