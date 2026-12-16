import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadPage } from "@/server/page";
import { ENTITY_TYPES, getEntity, listEntities, listJurisdictions } from "@/server/domain/company";
import { hasPermission } from "@/server/permissions/policy";
import { Card, DefinitionList, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/labels";
import { formatDate, humanize } from "@/lib/format";
import { EntityForm, RelationshipForm } from "../entity-forms";
import { getGovernance, GOVERNANCE_KINDS, OFFICER_ROLES } from "@/server/domain/governance";
import { listDocuments } from "@/server/domain/documents";
import { CeaseOfficer, GovernanceForm, OfficerForm } from "./governance-forms";

export const metadata: Metadata = { title: "Entity" };

export default async function EntityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await loadPage("entities.read", async (tx, a) => {
    const e = await getEntity(tx, a, id);
    if (!e) return null;
    return {
      e, all: await listEntities(tx, a), jurisdictions: await listJurisdictions(tx), governance: await getGovernance(tx, a, id),
      documents: hasPermission(a.role, "entities.manage") && hasPermission(a.role, "documents.read") ? (await listDocuments(tx, a)).map((d) => ({ id: d.id, title: d.title })) : [],
    };
  });
  if (!page.allowed) return null;
  if (!page.data) notFound();
  const { ctx } = page;
  const data = page.data!;
  const { entity: e, relationships } = data.e;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: ctx.org.defaultTimezone }).format(new Date());
  const canManage = hasPermission(ctx.role, "entities.manage");
  const fmt = { locale: ctx.org.defaultLocale };
  return (
    <>
      <PageHeader eyebrow={<Link href="/entities" className="hover:text-ink">Entities</Link>} title={e.legalName}
        description={<span className="flex items-center gap-2"><StatusBadge value={e.status} /><span className="text-[13px]">{e.entityType} · {data.jurisdictions.find((j) => j.code === e.jurisdictionCode)?.name ?? e.jurisdictionCode}</span></span>} />
      <div className="grid lg:grid-cols-[1fr_320px] gap-8">
        <div className="min-w-0">
          {canManage ? (
            <Card className="p-6"><EntityForm types={ENTITY_TYPES} jurisdictions={data.jurisdictions} values={{ ...e, id: e.id }} /></Card>
          ) : (
            <DefinitionList items={[
              { label: "Registration number", value: e.registrationNumber }, { label: "Tax identifier", value: e.taxIdentifier },
              { label: "Incorporated", value: e.incorporationDate ? formatDate(e.incorporationDate, fmt) : null }, { label: "Registered address", value: e.registeredAddress },
            ]} />
          )}
          <section className="mt-10" aria-labelledby="officers">
            <SectionTitle id="officers">Directors and officers</SectionTitle>
            {data.governance.officers.length === 0 ? <p className="text-[13px] text-muted mb-4">No officers recorded.</p> : (
              <Card className="divide-y divide-line mb-4">
                {data.governance.officers.map((o) => (
                  <div key={o.id} className={`px-4 py-2.5 flex items-center gap-3 ${o.ceasedOn ? "text-muted" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium">{o.personName}</p>
                      <p className="text-xs text-muted">{humanize(o.role)}{o.appointedOn ? ` · appointed ${formatDate(o.appointedOn, fmt)}` : ""}{o.ceasedOn ? ` · ceased ${formatDate(o.ceasedOn, fmt)}` : ""}</p>
                    </div>
                    {canManage && !o.ceasedOn && <CeaseOfficer entityId={e.id} officerId={o.id} today={today} />}
                  </div>
                ))}
              </Card>
            )}
            {canManage && <div className="max-w-xl"><OfficerForm entityId={e.id} roles={OFFICER_ROLES} /></div>}
          </section>
          <section className="mt-10" aria-labelledby="records">
            <SectionTitle id="records">Board and shareholder records</SectionTitle>
            {data.governance.records.length === 0 ? <p className="text-[13px] text-muted mb-4">No meetings, resolutions or filings recorded.</p> : (
              <ol className="flex flex-col gap-4 mb-5">
                {data.governance.records.map((r) => (
                  <li key={r.id} className="border-l-2 border-line pl-4">
                    <p className="text-xs text-muted">{formatDate(r.heldOn, fmt)} · {humanize(r.kind)}</p>
                    <p className="text-[14px] font-medium">{r.title}</p>
                    {r.summary && <p className="text-[13.5px] text-ink-2 whitespace-pre-wrap mt-0.5">{r.summary}</p>}
                    {r.document && (r.document.id
                      ? <Link href={`/vault/${r.document.id}`} className="text-[13px] text-forest hover:underline">{r.document.title}</Link>
                      : <p className="text-[13px] text-muted">Linked document restricted</p>)}
                  </li>
                ))}
              </ol>
            )}
            {canManage && <div className="max-w-2xl"><GovernanceForm entityId={e.id} kinds={GOVERNANCE_KINDS} documents={data.documents} /></div>}
          </section>
        </div>
        <aside>
          <SectionTitle>Group structure</SectionTitle>
          <ul className="flex flex-col gap-2 mb-5">
            {relationships.length === 0 && <li className="text-[13px] text-muted">No relationships recorded.</li>}
            {relationships.map((r) => {
              const parent = r.parentId === e.id;
              return (
                <li key={r.id} className="text-[13.5px]">
                  {parent ? <>Owns <Link className="font-medium hover:text-forest" href={`/entities/${r.childId}`}>{r.childName}</Link></> : <>Owned by <Link className="font-medium hover:text-forest" href={`/entities/${r.parentId}`}>{r.parentName}</Link></>}
                  <span className="text-xs text-muted"> · {humanize(r.type)}{r.pct ? ` · ${Number(r.pct)}%` : ""}</span>
                </li>
              );
            })}
          </ul>
          {canManage && <RelationshipForm entityId={e.id} others={data.all.filter((x) => x.id !== e.id).map((x) => ({ id: x.id, legalName: x.legalName }))} />}
        </aside>
      </div>
    </>
  );
}
