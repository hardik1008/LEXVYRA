import type { Metadata } from "next";
import Link from "next/link";
import { loadPage } from "@/server/page";
import { CLAUSE_TYPES, getPlaybook } from "@/server/domain/playbooks";
import { hasPermission } from "@/server/permissions/policy";
import { Card, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/labels";
import { formatDateTime } from "@/lib/format";
import { ActivateButton, PositionForm, RemovePosition, ReviseForm } from "../playbook-forms";

export const metadata: Metadata = { title: "Playbook" };

export default async function PlaybookPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const { id } = await params;
  const { v } = await searchParams;
  const page = await loadPage("playbooks.read", (tx, a) => getPlaybook(tx, a, id));
  if (!page.allowed) return null;
  const { ctx, data } = page;
  const canEdit = hasPermission(ctx.role, "playbooks.edit");
  const canActivate = hasPermission(ctx.role, "playbooks.activate");
  const fmt = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  const draft = data.versions.find((x) => x.status === "DRAFT");
  const active = data.versions.find((x) => x.status === "ACTIVE");
  const shown = data.versions.find((x) => x.id === v) ?? (canEdit && draft ? draft : active ?? draft ?? data.versions[0]);
  const positions = data.positions.filter((p) => p.versionId === shown?.id);
  const editable = canEdit && shown?.status === "DRAFT";

  return (
    <>
      <PageHeader eyebrow={<Link href="/playbooks" className="hover:text-ink">Playbooks</Link>} title={data.playbook.name}
        description={<span className="flex items-center gap-2 text-[13px]">{data.playbook.contractType}{shown && <><span>·</span><span>Viewing v{shown.versionNumber}</span><StatusBadge value={shown.status} /></>}</span>}
        actions={shown?.status === "DRAFT" && canActivate ? <ActivateButton playbookId={data.playbook.id} versionId={shown.id} /> : undefined} />
      {data.playbook.description && <p className="text-ink-2 mb-8 max-w-3xl">{data.playbook.description}</p>}
      <div className="grid lg:grid-cols-[1fr_280px] gap-8">
        <div className="flex flex-col gap-6 min-w-0">
          {shown?.status === "DRAFT" && !canActivate && <p className="text-[13px] text-muted">A legal administrator must activate this draft before it takes effect.</p>}
          {positions.length === 0 && <p className="text-muted text-[13px]">No positions in this version yet.</p>}
          {positions.map((p) => (
            <Card key={p.id} className="p-5">
              <div className="flex items-start justify-between gap-3 mb-3">
                <h3 className="text-[16px]">{p.clauseType}</h3>
                {editable && <RemovePosition playbookId={data.playbook.id} versionId={shown!.id} positionId={p.id} />}
              </div>
              <dl className="grid sm:grid-cols-3 gap-4 text-[13.5px]">
                <div><dt className="text-xs uppercase tracking-[0.06em] text-forest mb-1">Preferred</dt><dd className="whitespace-pre-wrap">{p.preferredPosition}</dd></div>
                <div><dt className="text-xs uppercase tracking-[0.06em] text-warning mb-1">Fallback</dt><dd className="whitespace-pre-wrap">{p.fallbackPosition ?? <span className="text-faint">—</span>}</dd></div>
                <div><dt className="text-xs uppercase tracking-[0.06em] text-danger mb-1">Walk away</dt><dd className="whitespace-pre-wrap">{p.walkAwayPosition ?? <span className="text-faint">—</span>}</dd></div>
              </dl>
              {p.guidance && <p className="mt-3 pt-3 border-t border-line text-[13px] text-muted whitespace-pre-wrap">{p.guidance}</p>}
            </Card>
          ))}
          {editable && <Card className="p-5"><SectionTitle>Add a clause position</SectionTitle><PositionForm playbookId={data.playbook.id} versionId={shown!.id} clauseTypes={CLAUSE_TYPES} /></Card>}
        </div>
        <aside className="flex flex-col gap-6">
          <section>
            <SectionTitle>Versions</SectionTitle>
            <ol className="flex flex-col gap-2">
              {data.versions.map((x) => (
                <li key={x.id}>
                  <Link href={`/playbooks/${data.playbook.id}?v=${x.id}`} className={`block rounded-md px-3 py-2 border ${x.id === shown?.id ? "border-forest/40 bg-forest-50" : "border-transparent hover:bg-sunken"}`}>
                    <span className="flex items-center justify-between"><span className="font-medium">v{x.versionNumber}</span><StatusBadge value={x.status} /></span>
                    <span className="block text-xs text-muted mt-0.5">{x.changeSummary}</span>
                    <span className="block text-xs text-faint mt-0.5">{x.activatedAt ? `Activated by ${x.activatedByName} · ${formatDateTime(x.activatedAt, fmt)}` : `Drafted by ${x.createdByName}`}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
          {canEdit && !draft && <ReviseForm playbookId={data.playbook.id} />}
        </aside>
      </div>
    </>
  );
}
