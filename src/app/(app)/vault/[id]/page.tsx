import type { Metadata } from "next";
import Link from "next/link";
import { Download, ShieldCheck } from "lucide-react";
import { loadPage } from "@/server/page";
import { getDocumentDetail, shareCandidates } from "@/server/domain/documents";
import { readableMatterOptions } from "@/server/domain/matters";
import { Card, DefinitionList, Notice, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { buttonClass } from "@/components/ui/button";
import { ClassificationBadge, StatusBadge } from "@/components/labels";
import { formatBytes, formatDate, formatDateTime, humanize } from "@/lib/format";
import { NewVersionForm } from "../upload/upload-form";
import { ArchiveButton, GrantForm, HoldForm, LinkMatterForm, RevokeGrant } from "./doc-forms";

export const metadata: Metadata = { title: "Document" };

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await loadPage("documents.read", async (tx, a) => {
    const d = await getDocumentDetail(tx, a, id);
    return {
      ...d,
      members: d.canShare ? (await shareCandidates(tx, a)).filter((m) => m.userId !== d.document.createdBy && !d.grants.some((g) => g.userId === m.userId)) : [],
      matters: d.canEdit ? await readableMatterOptions(tx, a) : [],
    };
  });
  if (!page.allowed) return null;
  const { ctx, data } = page;
  const d = data.document;
  const fmt = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  const current = data.versions.find((v) => v.id === d.currentVersionId);

  return (
    <>
      <PageHeader
        eyebrow={<Link href="/vault" className="hover:text-ink">Contracts & Vault</Link>}
        title={d.title}
        description={<span className="flex flex-wrap items-center gap-2"><ClassificationBadge value={d.classification} /><span className="text-[13px]">{d.documentType}</span>{d.status === "ARCHIVED" && <StatusBadge value="ARCHIVED" />}{d.legalHold && <StatusBadge value="URGENT" label="Legal hold" />}</span>}
        actions={<>
          {current && <a href={`/api/documents/${d.id}/versions/${current.id}/download`} className={buttonClass()}><Download className="size-4" aria-hidden />Download v{current.versionNumber}</a>}
          {data.canArchive && <ArchiveButton documentId={d.id} archived={d.status === "ARCHIVED"} />}
        </>}
      />
      {d.legalHold && <div className="mb-6"><Notice tone="danger" title="Legal hold">This document cannot be deleted while the hold is in place. Reason: {d.legalHoldReason}</Notice></div>}
      <div className="grid lg:grid-cols-[1fr_320px] gap-8">
        <div className="flex flex-col gap-8 min-w-0">
          <section aria-labelledby="versions">
            <SectionTitle id="versions">Version history</SectionTitle>
            <Card className="divide-y divide-line">
              {data.versions.map((v) => (
                <div key={v.id} className="px-4 py-3 flex flex-wrap items-start gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">v{v.versionNumber} · <span className="font-normal">{v.originalFilename}</span></p>
                    <p className="text-xs text-muted mt-0.5">{v.uploadedBy} · {formatDateTime(v.createdAt, fmt)} · {formatBytes(v.sizeBytes)}</p>
                    {v.changeNote && <p className="text-[13px] text-ink-2 mt-1">{v.changeNote}</p>}
                    {v.sha256 && v.status === "AVAILABLE" && (
                      <p className="text-[11px] text-muted mt-1 flex items-center gap-1 font-mono break-all"><ShieldCheck className="size-3 text-forest shrink-0" aria-label="Integrity verified" />SHA-256 {v.sha256}</p>
                    )}
                    {v.failureReason && <p className="text-xs text-danger mt-1">{v.failureReason}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    {v.id === d.currentVersionId && <StatusBadge value="ACTIVE" label="Current" />}
                    {v.status !== "AVAILABLE" && <StatusBadge value={v.status} />}
                    {v.status === "AVAILABLE" && <a className={buttonClass("ghost", "sm")} href={`/api/documents/${d.id}/versions/${v.id}/download`} aria-label={`Download version ${v.versionNumber}`}><Download className="size-3.5" aria-hidden /></a>}
                  </div>
                </div>
              ))}
            </Card>
            {data.canEdit && d.status === "AVAILABLE" && <div className="mt-5 max-w-lg"><NewVersionForm documentId={d.id} /></div>}
          </section>
          <section aria-labelledby="links">
            <SectionTitle id="links">Linked matters</SectionTitle>
            {data.links.length === 0 ? <p className="text-[13px] text-muted mb-3">Not linked to any matter you can see.</p> : (
              <ul className="mb-4 flex flex-col gap-1">{data.links.map((l) => <li key={l.matterId}><Link href={`/matters/${l.matterId}`} className="hover:text-forest"><span className="font-mono text-xs text-muted mr-2">{l.reference}</span>{l.title}</Link></li>)}</ul>
            )}
            {data.canEdit && <div className="max-w-lg"><LinkMatterForm documentId={d.id} matters={data.matters.filter((m) => !data.links.some((l) => l.matterId === m.id))} /></div>}
          </section>
        </div>
        <aside className="flex flex-col gap-8">
          <section aria-labelledby="meta">
            <SectionTitle id="meta">Details</SectionTitle>
            <DefinitionList items={[
              { label: "Owner", value: data.creatorName },
              { label: "Created", value: formatDate(d.createdAt, fmt) },
              { label: "Versions", value: String(data.versions.filter((v) => v.status === "AVAILABLE").length) },
              { label: "Last verified", value: current?.lastIntegrityCheckAt ? formatDateTime(current.lastIntegrityCheckAt, fmt) : null },
            ]} />
          </section>
          {data.canShare && (
            <section aria-labelledby="access">
              <SectionTitle id="access">Access</SectionTitle>
              <p className="text-xs text-muted mb-3">{d.classification === "RESTRICTED" ? "Restricted: only the owner and the people below." : d.classification === "CONFIDENTIAL" ? "Confidential: lawyers, legal admins, the owner and the people below." : "Internal: all members except external counsel, plus the people below."}</p>
              <ul className="flex flex-col gap-2 mb-4">
                {data.grants.length === 0 && <li className="text-[13px] text-muted">No explicit grants.</li>}
                {data.grants.map((g) => (
                  <li key={g.id} className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><p className="text-[13.5px] font-medium truncate">{g.name}</p><p className="text-xs text-muted">{humanize(g.access)}{g.expiresAt ? ` · until ${formatDate(g.expiresAt, fmt)}` : ""}</p></div>
                    <RevokeGrant documentId={d.id} grantId={g.id} name={g.name} />
                  </li>
                ))}
              </ul>
              {data.members.length > 0 && <GrantForm documentId={d.id} members={data.members} />}
            </section>
          )}
          {data.canHold && (
            <section aria-labelledby="hold"><SectionTitle id="hold">Legal hold</SectionTitle><HoldForm documentId={d.id} onHold={d.legalHold} /></section>
          )}
        </aside>
      </div>
    </>
  );
}
