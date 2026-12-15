import type { Metadata } from "next";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { loadPage } from "@/server/page";
import { ENTITY_TYPES, listEntities, listJurisdictions } from "@/server/domain/company";
import { hasPermission } from "@/server/permissions/policy";
import { EmptyState, PageHeader, Table, td, th } from "@/components/ui/primitives";
import { buttonClass } from "@/components/ui/button";
import { StatusBadge } from "@/components/labels";
import { Forbidden } from "@/components/forbidden";
import { NewEntity } from "./new-entity";

export const metadata: Metadata = { title: "Entities" };

export default async function Entities() {
  const page = await loadPage("entities.read", async (tx, a) => ({ entities: await listEntities(tx, a), jurisdictions: await listJurisdictions(tx) }));
  if (!page.allowed) return <Forbidden what="corporate entities" />;
  const { ctx, data } = page;
  const canManage = hasPermission(ctx.role, "entities.manage");
  return (
    <>
      <PageHeader title="Entities" description="Your corporate group: legal entities, where they are registered and how they relate."
        actions={<Link href="/entities/profile" className={buttonClass("secondary")}>Company profile</Link>} />
      {canManage && <div className="mb-6"><NewEntity types={ENTITY_TYPES} jurisdictions={data.jurisdictions} startOpen={data.entities.length === 0} /></div>}
      {data.entities.length === 0 ? (
        !canManage && <EmptyState icon={<Building2 className="size-6" />} title="No entities recorded" description="An administrator or lawyer can add the organisation's legal entities." />
      ) : (
        <Table label="Legal entities">
          <thead><tr><th className={th}>Entity</th><th className={th}>Type</th><th className={th}>Jurisdiction</th><th className={th}>Registration</th><th className={th}>Status</th></tr></thead>
          <tbody>
            {data.entities.map((e) => (
              <tr key={e.id} className="hover:bg-sunken/40">
                <td className={td}><Link href={`/entities/${e.id}`} className="font-medium hover:text-forest">{e.legalName}</Link>{e.isPrimary && <span className="ml-2 text-xs text-forest">Primary</span>}</td>
                <td className={td}>{e.entityType}</td>
                <td className={td}>{e.jurisdictionName ?? e.jurisdictionCode}</td>
                <td className={`${td} font-mono text-xs`}>{e.registrationNumber ?? "—"}</td>
                <td className={td}><StatusBadge value={e.status} /></td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
