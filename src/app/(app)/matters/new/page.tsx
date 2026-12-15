import type { Metadata } from "next";
import { loadPage } from "@/server/page";
import { MATTER_TYPES, PRIORITIES } from "@/server/domain/matters";
import { listJurisdictions } from "@/server/domain/company";
import { Card, PageHeader } from "@/components/ui/primitives";
import { Forbidden } from "@/components/forbidden";
import { MatterForm } from "./matter-form";

export const metadata: Metadata = { title: "New matter" };

export default async function NewMatter() {
  const page = await loadPage("matters.create", (tx) => listJurisdictions(tx));
  if (!page.allowed) return <Forbidden what="creating matters" />;
  return (
    <>
      <PageHeader eyebrow="Matters" title="Open a matter" description="You will be the matter lead. New matters are restricted by default; add participants after opening it." />
      <Card className="p-6 max-w-2xl"><MatterForm types={MATTER_TYPES} priorities={PRIORITIES} jurisdictions={page.data} /></Card>
    </>
  );
}
