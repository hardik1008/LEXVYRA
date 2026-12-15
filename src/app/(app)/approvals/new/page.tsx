import type { Metadata } from "next";
import Link from "next/link";
import { loadPage } from "@/server/page";
import { listPolicies } from "@/server/domain/approvals";
import { listJurisdictions } from "@/server/domain/company";
import { readableMatterOptions } from "@/server/domain/matters";
import { hasPermission } from "@/server/permissions/policy";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { buttonClass } from "@/components/ui/button";
import { Forbidden } from "@/components/forbidden";
import { RequestForm } from "../request-form";

export const metadata: Metadata = { title: "New approval request" };

export default async function NewRequest({ searchParams }: { searchParams: Promise<{ policy?: string; matter?: string }> }) {
  const sp = await searchParams;
  const page = await loadPage("approvals.request", async (tx, a) => ({
    policies: (await listPolicies(tx, a)).filter((p) => p.activeVersionId),
    matters: await readableMatterOptions(tx, a),
    jurisdictions: await listJurisdictions(tx),
  }));
  if (!page.allowed) return <Forbidden what="approval requests" />;
  const { ctx, data } = page;
  return (
    <>
      <PageHeader eyebrow={<Link href="/approvals" className="hover:text-ink">Approvals</Link>} title="New approval request" description="The policy is evaluated against the facts you state. If it applies, the request is routed to the required approvers; you cannot approve your own request." />
      {data.policies.length === 0 ? (
        <EmptyState title="No active approval policies" description="A request is routed by an active policy. Ask an administrator to create and activate one first."
          action={hasPermission(ctx.role, "policies.edit") ? <Link href="/approvals/policies" className={buttonClass("primary")}>Set up policies</Link> : undefined} />
      ) : (
        <Card className="p-6 max-w-3xl">
          <RequestForm policies={data.policies} matters={data.matters} jurisdictions={data.jurisdictions} currency={ctx.org.defaultCurrency} defaultPolicy={sp.policy} defaultMatter={sp.matter} />
        </Card>
      )}
    </>
  );
}
