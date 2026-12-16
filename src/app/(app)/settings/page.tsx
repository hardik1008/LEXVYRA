import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { loadPage } from "@/server/page";
import { organizations } from "@/server/db/schema";
import { capabilities } from "@/server/env";
import { aiReadiness } from "@/server/ai/registry";
import { hasPermission } from "@/server/permissions/policy";
import { Badge, Card, DefinitionList, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { buttonClass } from "@/components/ui/button";
import { humanize } from "@/lib/format";
import { OrgSettingsForm } from "./settings-forms";

export const metadata: Metadata = { title: "Settings" };

function Cap({ on, label, detail }: { on: boolean; label: string; detail: string }) {
  return (
    <li className="flex items-start justify-between gap-4 py-3 border-b border-line last:border-0">
      <div><p className="text-[14px]">{label}</p><p className="text-xs text-muted mt-0.5">{detail}</p></div>
      <Badge tone={on ? "forest" : "neutral"}>{on ? "Enabled" : "Not configured"}</Badge>
    </li>
  );
}

export default async function Settings() {
  const page = await loadPage(null, async (tx, a) => {
    const [org] = await tx.select().from(organizations).where(eq(organizations.id, a.orgId));
    return org;
  });
  const { ctx } = page;
  const org = page.allowed ? page.data : null;
  const ai = aiReadiness();
  const canManage = hasPermission(ctx.role, "org.manage");
  return (
    <>
      <PageHeader title="Settings" description={`${ctx.org.name} · your role: ${humanize(ctx.role)}`}
        actions={hasPermission(ctx.role, "members.read") && <Link href="/settings/members" className={buttonClass("secondary")}>Members</Link>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <SectionTitle>Organisation</SectionTitle>
          {org && <OrgSettingsForm org={{ name: org.name, defaultTimezone: org.defaultTimezone, defaultCurrency: org.defaultCurrency, dataRegion: org.dataRegion }} disabled={!canManage} />}
          {!canManage && <p className="text-xs text-muted mt-3">Only owners and administrators can change these settings.</p>}
        </Card>
        <div className="flex flex-col gap-6">
          <Card className="p-5">
            <SectionTitle>Deployment capabilities</SectionTitle>
            <ul>
              <Cap on={ai.ready} label="AI answers (VYRA)" detail={ai.ready ? `${ai.provider} · ${ai.model}` : ai.reason} />
              <Cap on={capabilities.googleAuth} label="Google sign-in" detail="Requires Google OAuth client credentials." />
              <Cap on={capabilities.emailDelivery} label="Email delivery" detail={capabilities.emailDelivery ? "Invitations, email verification, password reset, reminders and escalations are emailed." : "Not configured: invitation links are shared manually; password reset, reminders and escalations are unavailable."} />
              <Cap on={capabilities.malwareScanning} label="Malware scanning of uploads" detail="Uploads are type-checked by content signature. No antivirus scan is performed." />
            </ul>
          </Card>
          <Card className="p-5">
            <SectionTitle action={<Link href="/settings/security" className={buttonClass("ghost", "sm")}>Security</Link>}>Account</SectionTitle>
            <DefinitionList items={[{ label: "Name", value: ctx.user.name }, { label: "Email", value: ctx.user.email }]} />
          </Card>
          <Card className="p-5">
            <SectionTitle>Security model</SectionTitle>
            <ul className="text-[13.5px] text-ink-2 list-disc pl-4 flex flex-col gap-1.5">
              <li>Every query runs with database row-level security bound to this organisation.</li>
              <li>Restricted matters and documents are visible only to their participants — owners and administrators included.</li>
              <li>Approvals cannot be decided by their requester; decisions are permanent and audited.</li>
              <li>The audit log is append-only at the database level.</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
