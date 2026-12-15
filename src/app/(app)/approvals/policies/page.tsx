import type { Metadata } from "next";
import Link from "next/link";
import { Scale } from "lucide-react";
import { loadPage } from "@/server/page";
import { listPolicies, memberDirectory, TRIGGERS } from "@/server/domain/approvals";
import { listJurisdictions } from "@/server/domain/company";
import { describeCondition, policyDefinitionSchema } from "@/server/domain/policy-engine";
import { hasPermission } from "@/server/permissions/policy";
import { Card, EmptyState, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/labels";
import { Forbidden } from "@/components/forbidden";
import { humanize } from "@/lib/format";
import { ActivatePolicy, PolicyBuilder } from "../policy-builder";

export const metadata: Metadata = { title: "Approval policies" };

export default async function Policies() {
  const page = await loadPage("policies.read", async (tx, a) => ({
    policies: await listPolicies(tx, a),
    members: await memberDirectory(tx, a),
    jurisdictions: await listJurisdictions(tx),
  }));
  if (!page.allowed) return <Forbidden what="approval policies" />;
  const { ctx, data } = page;
  const canEdit = hasPermission(ctx.role, "policies.edit");
  const canActivate = hasPermission(ctx.role, "policies.activate");
  const cur = ctx.org.defaultCurrency;
  const members = data.members.filter((m) => m.role !== "EXTERNAL_COUNSEL" && m.role !== "VIEWER");
  const nameOf = (id: string) => data.members.find((m) => m.userId === id)?.name ?? "Former member";
  const Summary = ({ def }: { def: unknown }) => {
    const p = policyDefinitionSchema.safeParse(def);
    if (!p.success) return <p className="text-[13px] text-danger">Definition is invalid and will not be applied.</p>;
    return (
      <div className="text-[13px] grid sm:grid-cols-2 gap-3">
        <div><p className="text-xs uppercase tracking-[0.06em] text-muted mb-1">When</p>{p.data.conditions.length ? <ul className="list-disc pl-4">{p.data.conditions.map((c, i) => <li key={i}>{describeCondition(c, cur)}</li>)}</ul> : <p>Always</p>}</div>
        <div><p className="text-xs uppercase tracking-[0.06em] text-muted mb-1">Approvers</p><ul className="list-disc pl-4">{p.data.approvers.map((x, i) => <li key={i}>{x.kind === "role" ? `${x.count} × ${humanize(x.role)}` : nameOf(x.userId)}</li>)}</ul></div>
      </div>
    );
  };
  return (
    <>
      <PageHeader eyebrow={<Link href="/approvals" className="hover:text-ink">Approvals</Link>} title="Approval policies"
        description="Declarative rules: when the stated facts meet every condition, the listed approvers must sign off. Active versions are immutable; edits create a new draft." />
      <div className="flex flex-col gap-6">
        {data.policies.length === 0 && !canEdit && <EmptyState icon={<Scale className="size-6" />} title="No approval policies" description="Your administrators have not defined any approval policies yet." />}
        {data.policies.map((p) => {
          const draftDef = policyDefinitionSchema.safeParse(p.draftDefinition);
          return (
            <Card key={p.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-serif text-[18px]">{p.name}</h2>
                  <p className="text-[13px] text-muted">{humanize(p.trigger)}{p.description ? ` · ${p.description}` : ""}</p>
                </div>
                <div className="flex items-center gap-2">
                  {p.activeVersion ? <StatusBadge value="ACTIVE" label={`Active v${p.activeVersion}`} /> : <StatusBadge value="DRAFT" label="Not active" />}
                  {p.activeVersionId && hasPermission(ctx.role, "approvals.request") && <Link href={`/approvals/new?policy=${p.id}`} className="text-[13px] text-forest hover:underline">Request</Link>}
                </div>
              </div>
              {p.activeVersionId && <Summary def={p.activeDefinition} />}
              {p.draftVersionId && (
                <div className="mt-5 pt-5 border-t border-line">
                  <div className="flex items-center justify-between gap-3 mb-3"><SectionTitle>Draft v{p.draftVersion}</SectionTitle>{canActivate && <ActivatePolicy versionId={p.draftVersionId} />}</div>
                  {canEdit && draftDef.success ? (
                    <PolicyBuilder triggers={TRIGGERS} members={members} jurisdictions={data.jurisdictions} currency={cur} existing={{ policyId: p.id, definition: draftDef.data }} />
                  ) : <Summary def={p.draftDefinition} />}
                </div>
              )}
              {!p.draftVersionId && canEdit && p.activeVersionId && (
                <details className="mt-5 pt-5 border-t border-line">
                  <summary className="cursor-pointer text-[13px] text-forest">Revise this policy</summary>
                  <div className="mt-4">
                    <PolicyBuilder triggers={TRIGGERS} members={members} jurisdictions={data.jurisdictions} currency={cur} existing={{ policyId: p.id, definition: policyDefinitionSchema.parse(p.activeDefinition) }} />
                  </div>
                </details>
              )}
            </Card>
          );
        })}
        {canEdit && (
          <Card className="p-5">
            <SectionTitle>New policy</SectionTitle>
            <PolicyBuilder triggers={TRIGGERS} members={members} jurisdictions={data.jurisdictions} currency={cur} />
          </Card>
        )}
      </div>
    </>
  );
}
