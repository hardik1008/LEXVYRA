import type { Metadata } from "next";
import Link from "next/link";
import { FileLock2, Search, Upload } from "lucide-react";
import { loadPage } from "@/server/page";
import { DOCUMENT_TYPES, listDocuments, listMyIncompleteUploads, reconcileUploads } from "@/server/domain/documents";
import { getOrgContext } from "@/server/tenancy/context";
import { actorOf } from "@/server/page";
import { hasPermission } from "@/server/permissions/policy";
import { EmptyState, Notice, PageHeader, Table, td, th } from "@/components/ui/primitives";
import { buttonClass } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { ClassificationBadge, StatusBadge } from "@/components/labels";
import { Forbidden } from "@/components/forbidden";
import { formatBytes, formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Contracts & Vault" };

export default async function Vault({ searchParams }: { searchParams: Promise<{ q?: string; type?: string; archived?: string }> }) {
  const sp = await searchParams;
  const ctx = await getOrgContext();
  if (ctx && hasPermission(ctx.role, "documents.upload")) await reconcileUploads(actorOf(ctx)).catch(() => 0);
  const page = await loadPage("documents.read", async (tx, a) => ({
    docs: await listDocuments(tx, a, { q: sp.q?.slice(0, 100), type: sp.type, status: sp.archived === "1" ? "ARCHIVED" : "AVAILABLE" }),
    incomplete: await listMyIncompleteUploads(tx, a),
  }));
  if (!page.allowed) return <Forbidden what="the document vault" />;
  const { ctx: c, data } = page;
  const canUpload = hasPermission(c.role, "documents.upload");
  const filtered = Boolean(sp.q || sp.type);
  return (
    <>
      <PageHeader
        title="Contracts & Vault"
        description="Private, versioned storage. Every version is fingerprinted with SHA-256 and verified on download. You see only documents you own, were granted, or that your role may read."
        actions={canUpload && <Link href="/vault/upload" className={buttonClass()}><Upload className="size-4" aria-hidden />Upload</Link>}
      />
      {data.incomplete.length > 0 && (
        <div className="mb-6">
          <Notice tone="warning" title="Uploads that need attention">
            <ul className="mt-1 list-disc pl-5">
              {data.incomplete.map((u) => <li key={u.id}>{u.filename} — <StatusBadge value={u.status} />. Upload the file again; nothing from this attempt was published.</li>)}
            </ul>
          </Notice>
        </div>
      )}
      <form className="flex flex-wrap items-end gap-3 mb-5" role="search">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
          <Input name="q" defaultValue={sp.q ?? ""} placeholder="Search by title" aria-label="Search documents" className="pl-9" />
        </div>
        <Select name="type" defaultValue={sp.type ?? ""} aria-label="Document type" className="w-52">
          <option value="">All types</option>
          {DOCUMENT_TYPES.map((t) => <option key={t}>{t}</option>)}
        </Select>
        <label className="flex items-center gap-2 text-[13px] text-ink-2 h-9"><input type="checkbox" name="archived" value="1" defaultChecked={sp.archived === "1"} className="accent-forest" /> Archived</label>
        <button className={buttonClass("secondary")}>Apply</button>
      </form>
      {data.docs.length === 0 ? (
        <EmptyState icon={<FileLock2 className="size-6" />} title={filtered ? "No documents match" : "The vault is empty"}
          description={filtered ? "Try a different search." : "Upload contracts, policies, board records and correspondence. Documents are restricted by default."}
          action={!filtered && canUpload ? <Link href="/vault/upload" className={buttonClass()}>Upload a document</Link> : undefined} />
      ) : (
        <Table label="Documents">
          <thead><tr><th className={th}>Document</th><th className={th}>Type</th><th className={th}>Confidentiality</th><th className={th}>Version</th><th className={th}>Updated</th></tr></thead>
          <tbody>
            {data.docs.map((d) => (
              <tr key={d.id} className="hover:bg-sunken/40">
                <td className={td}>
                  <Link href={`/vault/${d.id}`} className="font-medium hover:text-forest">{d.title}</Link>
                  <div className="text-xs text-muted mt-0.5 truncate max-w-[340px]">{d.filename} · {formatBytes(d.sizeBytes)}{d.legalHold && <span className="text-danger font-medium"> · Legal hold</span>}</div>
                </td>
                <td className={td}>{d.documentType}</td>
                <td className={td}><ClassificationBadge value={d.classification} /></td>
                <td className={td}>v{d.versionNumber}</td>
                <td className={`${td} whitespace-nowrap`}>{formatDate(d.updatedAt, { locale: c.org.defaultLocale, timeZone: c.org.defaultTimezone })}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
