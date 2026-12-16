import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { loadPage } from "@/server/page";
import { account, user } from "@/server/db/schema";
import { Card, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/labels";
import { EnableMfa, ManageMfa } from "./mfa-forms";

export const metadata: Metadata = { title: "Security" };

export default async function SecurityPage() {
  const page = await loadPage(null, async (tx, a) => {
    const [u] = await tx.select({ twoFactorEnabled: user.twoFactorEnabled }).from(user).where(eq(user.id, a.userId));
    const accounts = await tx.select({ providerId: account.providerId }).from(account).where(eq(account.userId, a.userId));
    return { mfa: u?.twoFactorEnabled ?? false, hasPassword: accounts.some((x) => x.providerId === "credential") };
  });
  if (!page.allowed) return null;
  const { data } = page;
  return (
    <>
      <PageHeader eyebrow={<Link href="/settings" className="hover:text-ink">Settings</Link>} title="Security" description="Protect your account with a second step at sign-in." />
      <Card className="p-6 max-w-2xl">
        <SectionTitle action={<StatusBadge value={data.mfa ? "ACTIVE" : "DRAFT"} label={data.mfa ? "On" : "Off"} />}>Two-step verification</SectionTitle>
        {!data.hasPassword ? (
          <p className="text-[14px] text-muted">Your account signs in through Google. Manage two-step verification in your Google account.</p>
        ) : data.mfa ? <ManageMfa /> : <EnableMfa />}
      </Card>
    </>
  );
}
