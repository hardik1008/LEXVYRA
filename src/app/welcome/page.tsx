import type { Metadata } from "next";
import Link from "next/link";
import { requireUser, listMyOrganizations } from "@/server/tenancy/context";
import { Card } from "@/components/ui/primitives";
import { Monogram, Wordmark } from "@/components/brand";
import { buttonClass } from "@/components/ui/button";
import { SignOutButton } from "@/components/sign-out-button";
import { CreateOrgForm } from "./create-org-form";

export const metadata: Metadata = { title: "Set up your organisation" };

export default async function Welcome() {
  const user = await requireUser();
  const orgs = await listMyOrganizations(user.id);
  return (
    <div className="min-h-dvh">
      <header className="px-6 h-16 flex items-center justify-between">
        <span className="flex items-center gap-2.5"><Monogram /><Wordmark className="text-[15px]" /></span>
        <SignOutButton />
      </header>
      <main className="mx-auto max-w-xl px-6 pt-8 pb-20">
        <p className="text-xs font-medium uppercase tracking-[0.12em] text-forest mb-3">Welcome, {user.name.split(" ")[0]}</p>
        <h1 className="text-[30px] leading-tight mb-2">Create your organisation</h1>
        <p className="text-muted mb-8">
          An organisation is your secure, isolated workspace. You&rsquo;ll be its owner. Owners manage the workspace but
          do not automatically see restricted legal matters.
        </p>
        <Card className="p-6"><CreateOrgForm /></Card>
        <p className="text-[13px] text-muted mt-6">
          Joining an existing team? Open the invitation link your administrator shared with you.
        </p>
        {orgs.length > 0 && (
          <Link href="/home" className={buttonClass("ghost", "sm", "mt-4 -ml-3")}>Back to {orgs[0].name}</Link>
        )}
      </main>
    </div>
  );
}
