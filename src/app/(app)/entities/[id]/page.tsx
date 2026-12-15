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

export const metadata: Metadata = { title: "Entity" };

export default async function EntityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await loadPage("entities.read", async (tx, a) => ({ e: await getEntity(tx, a, id), all: await listEntities(tx, a), jurisdictions: await listJurisdictions(tx) }));
  if (!page.allowed) return null;
  if (!page.data.e) notFound();
  const { ctx, data } = page;
  const { entity: e, relationships } = data.e!;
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
