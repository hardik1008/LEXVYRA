import type { Metadata } from "next";
import { loadPage } from "@/server/page";
import { setupChecklist } from "@/server/domain/dashboard";
import { capabilities } from "@/server/env";
import { aiReadiness } from "@/server/ai/registry";
import { storage } from "@/server/storage";
import { Card, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/labels";
import { SetupChecklist } from "@/components/setup-checklist";
import { Forbidden } from "@/components/forbidden";
import { CompleteButton } from "./complete-button";

export const metadata: Metadata = { title: "Setup" };

export default async function Onboarding() {
  const page = await loadPage("org.manage", (tx, a) => setupChecklist(tx, a));
  if (!page.allowed) return <Forbidden what="workspace setup" />;
  const ai = aiReadiness();
  const st = storage().capabilities();
  const rows: { name: string; state: "ok" | "off" | "limited"; detail: string }[] = [
    { name: "Email & password sign-in", state: "ok", detail: "Active. Passwords are hashed by the authentication library; sign-in is rate limited." },
    { name: "Google sign-in", state: capabilities.googleAuth ? "ok" : "off", detail: capabilities.googleAuth ? "Configured." : "Not configured — requires Google OAuth credentials." },
    { name: "Email delivery", state: "off", detail: "Not integrated. Invitations are shared as secure links you copy and send yourself." },
    { name: "Document storage", state: "limited", detail: `${st.provider}: ${st.location}. Not replicated; encryption at rest depends on the host volume.` },
    { name: "Malware scanning", state: "off", detail: "Not integrated. Uploads are validated by type and file signature only." },
    { name: "VYRA AI", state: ai.ready ? "ok" : "off", detail: ai.ready ? `Configured: ${ai.provider} · ${ai.model}.` : ai.reason },
    { name: "Validated jurisdiction packs", state: "off", detail: "None. LEXVYRA does not state the law of any jurisdiction until a pack is validated by a qualified reviewer." },
  ];
  return (
    <>
      <PageHeader title="Workspace setup" description="What is configured in this workspace, and what is not yet available." actions={!page.data.completedAt && <CompleteButton />} />
      <div className="grid lg:grid-cols-2 gap-8">
        <div><SetupChecklist steps={page.data.steps} /></div>
        <section aria-labelledby="caps">
          <SectionTitle id="caps">Capabilities</SectionTitle>
          <Card className="divide-y divide-line">
            {rows.map((r) => (
              <div key={r.name} className="px-4 py-3 flex items-start justify-between gap-4">
                <div><p className="font-medium text-[13.5px]">{r.name}</p><p className="text-xs text-muted mt-0.5">{r.detail}</p></div>
                <StatusBadge value={r.state === "ok" ? "ACTIVE" : r.state === "limited" ? "ON_HOLD" : "CLOSED"} label={r.state === "ok" ? "Active" : r.state === "limited" ? "Limited" : "Not available"} />
              </div>
            ))}
          </Card>
        </section>
      </div>
    </>
  );
}
