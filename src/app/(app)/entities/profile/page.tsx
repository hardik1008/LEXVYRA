import type { Metadata } from "next";
import Link from "next/link";
import { loadPage } from "@/server/page";
import { getCompanyProfile, listJurisdictions } from "@/server/domain/company";
import { hasPermission } from "@/server/permissions/policy";
import { Card, PageHeader } from "@/components/ui/primitives";
import { Forbidden } from "@/components/forbidden";
import { ProfileForm } from "../entity-forms";

export const metadata: Metadata = { title: "Company profile" };

export default async function Profile() {
  const page = await loadPage("company.read", async (tx, a) => ({ profile: await getCompanyProfile(tx, a), jurisdictions: await listJurisdictions(tx) }));
  if (!page.allowed) return <Forbidden what="the company profile" />;
  const { ctx, data } = page;
  const p = data.profile;
  const values = {
    legalName: p?.legalName ?? null, tradingName: p?.tradingName ?? null, registrationNumber: p?.registrationNumber ?? null,
    headquartersJurisdiction: p?.headquartersJurisdiction ?? null, industry: p?.industry ?? null, website: p?.website ?? null,
    description: p?.description ?? null, fiscalYearEndMonth: p?.fiscalYearEndMonth ?? null, version: p?.version ?? 1,
  };
  return (
    <>
      <PageHeader eyebrow={<Link href="/entities" className="hover:text-ink">Entities</Link>} title="Company profile" description="Core facts about the organisation. VYRA can use these as user-recorded context for authorised members." />
      <Card className="p-6 max-w-3xl"><ProfileForm values={values} jurisdictions={data.jurisdictions} canEdit={hasPermission(ctx.role, "company.manage")} /></Card>
    </>
  );
}
