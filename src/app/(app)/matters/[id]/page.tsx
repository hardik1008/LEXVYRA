import type { Metadata } from "next";
import Link from "next/link";
import { FileText, Upload } from "lucide-react";
import { loadPage } from "@/server/page";
import { candidateParticipants, getMatterDetail } from "@/server/domain/matters";
import { Card, DefinitionList, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { buttonClass } from "@/components/ui/button";
import { ClassificationBadge, StatusBadge } from "@/components/labels";
import { daysUntil, formatDate, formatDateTime, humanize } from "@/lib/format";
import { ClassificationForm, NoteForm, ParticipantForm, RemoveParticipant, StatusForm, TaskForm, TaskToggle } from "./matter-forms";

export const metadata: Metadata = { title: "Matter" };

export default async function MatterDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await loadPage("matters.read", async (tx, a) => {
    const d = await getMatterDetail(tx, a, id);
    const candidates = d.canManageParticipants ? await candidateParticipants(tx, a, id) : [];
    return { ...d, candidates };
  });
  if (!page.allowed) return null;
  const { ctx, data } = page;
  const m = data.matter;
  const fmt = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  const openTasks = data.tasks.filter((t) => t.status === "TODO");

  return (
    <>
      <PageHeader
        eyebrow={<Link href="/matters" className="hover:text-ink">Matters</Link>}
        title={m.title}
        description={<span className="flex flex-wrap items-center gap-2"><span className="font-mono text-[13px]">{m.reference}</span><StatusBadge value={m.status} /><ClassificationBadge value={m.classification} />{m.priority !== "NORMAL" && <StatusBadge value={m.priority} />}</span>}
        actions={data.canEdit ? <StatusForm matterId={m.id} status={m.status} version={m.version} /> : undefined}
      />
      <div className="grid lg:grid-cols-[1fr_320px] gap-8">
        <div className="flex flex-col gap-8 min-w-0">
          {m.description && (
            <section aria-labelledby="desc"><SectionTitle id="desc">Brief</SectionTitle><p className="whitespace-pre-wrap leading-relaxed text-ink-2">{m.description}</p></section>
          )}
          <section aria-labelledby="tasks">
            <SectionTitle id="tasks">Tasks <span className="text-muted text-sm font-sans">{openTasks.length} open</span></SectionTitle>
            <Card className="divide-y divide-line">
              {data.tasks.length === 0 && <p className="px-4 py-4 text-muted text-[13px]">No tasks yet.</p>}
              {data.tasks.map((t) => {
                const days = t.dueDate ? daysUntil(t.dueDate) : null;
                return (
                  <div key={t.id} className="flex items-center gap-3 px-4 py-2.5">
                    {data.canEdit ? <TaskToggle matterId={m.id} taskId={t.id} done={t.status === "DONE"} title={t.title} /> : <span className="text-xs text-muted w-10">{t.status === "DONE" ? "Done" : "Open"}</span>}
                    <span className={`flex-1 min-w-0 ${t.status === "DONE" ? "line-through text-faint" : ""}`}>{t.title}</span>
                    {t.assigneeName && <span className="text-xs text-muted hidden sm:inline">{t.assigneeName}</span>}
                    {t.dueDate && <span className={`text-xs whitespace-nowrap ${t.status === "TODO" && days! < 0 ? "text-danger font-medium" : "text-muted"}`}>{t.status === "TODO" && days! < 0 ? "Overdue · " : ""}{formatDate(t.dueDate, fmt)}</span>}
                  </div>
                );
              })}
            </Card>
            {data.canEdit && <div className="mt-4"><TaskForm matterId={m.id} participants={data.participants} /></div>}
          </section>
          <section aria-labelledby="docs">
            <SectionTitle id="docs" action={data.canEdit && <Link href={`/vault/upload?matterId=${m.id}`} className={buttonClass("secondary", "sm")}><Upload className="size-3.5" aria-hidden />Upload</Link>}>Documents</SectionTitle>
            {data.documents.length === 0 ? (
              <p className="text-muted text-[13px]">No documents you can access are linked to this matter.</p>
            ) : (
              <Card className="divide-y divide-line">
                {data.documents.map((d) => (
                  <Link key={d.id} href={`/vault/${d.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-sunken/40">
                    <FileText className="size-4 text-muted shrink-0" aria-hidden />
                    <span className="flex-1 min-w-0 truncate font-medium">{d.title}</span>
                    <span className="text-xs text-muted hidden sm:inline">{d.documentType}</span>
                    <ClassificationBadge value={d.classification} />
                  </Link>
                ))}
              </Card>
            )}
          </section>
          <section aria-labelledby="notes">
            <SectionTitle id="notes">Notes</SectionTitle>
            {data.canEdit && <div className="mb-4"><NoteForm matterId={m.id} /></div>}
            <div className="flex flex-col gap-3">
              {data.notes.length === 0 && <p className="text-muted text-[13px]">No notes yet.</p>}
              {data.notes.map((n) => (
                <Card key={n.id} className="px-4 py-3">
                  <p className="text-xs text-muted mb-1">{n.authorName} · {formatDateTime(n.createdAt, fmt)}</p>
                  <p className="whitespace-pre-wrap">{n.body}</p>
                </Card>
              ))}
            </div>
          </section>
        </div>
        <aside className="flex flex-col gap-8">
          <section aria-labelledby="details">
            <SectionTitle id="details">Details</SectionTitle>
            <DefinitionList items={[
              { label: "Type", value: m.matterType },
              { label: "Counterparty", value: m.counterparty },
              { label: "Jurisdiction", value: m.jurisdictionCode },
              { label: "Target date", value: m.dueDate ? formatDate(m.dueDate, fmt) : null },
              { label: "Opened", value: formatDate(m.createdAt, fmt) },
              { label: "Closed", value: m.closedAt ? formatDate(m.closedAt, fmt) : null },
            ]} />
            {data.canManageParticipants && <div className="mt-4"><ClassificationForm matterId={m.id} classification={m.classification} /></div>}
          </section>
          <section aria-labelledby="people">
            <SectionTitle id="people">Participants</SectionTitle>
            <ul className="flex flex-col gap-2 mb-4">
              {data.participants.map((p) => (
                <li key={p.id} className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-medium truncate">{p.name}</p>
                    <p className="text-xs text-muted">{humanize(p.role)}{p.accessExpiresAt ? ` · until ${formatDate(p.accessExpiresAt, fmt)}` : ""}</p>
                  </div>
                  {data.canManageParticipants && p.userId !== ctx.user.id && <RemoveParticipant matterId={m.id} participantId={p.id} name={p.name} />}
                </li>
              ))}
            </ul>
            {data.canManageParticipants && <ParticipantForm matterId={m.id} candidates={data.candidates} />}
          </section>
          <section aria-labelledby="activity">
            <SectionTitle id="activity">Activity</SectionTitle>
            <ol className="flex flex-col gap-3 border-l border-line pl-4">
              {data.events.map((e) => (
                <li key={e.id} className="text-[13px]">
                  <p className="text-ink-2">{e.summary}</p>
                  <p className="text-xs text-faint">{e.actorName ?? "System"} · {formatDateTime(e.createdAt, fmt)}</p>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </>
  );
}
