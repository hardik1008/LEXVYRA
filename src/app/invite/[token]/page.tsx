import type { Metadata } from "next";
import Link from "next/link";
import { withScope } from "@/server/db/scope";
import { db } from "@/server/db/client";
import { lookupInvitation } from "@/server/domain/organizations";
import { getSessionUser } from "@/server/tenancy/context";
import { Card, Notice } from "@/components/ui/primitives";
import { buttonClass } from "@/components/ui/button";
import { Monogram, Wordmark } from "@/components/brand";
import { humanize } from "@/lib/format";
import { AcceptForm } from "./accept-form";

export const metadata: Metadata = { title: "Invitation" };

/** Server-side check; evaluated once per request. */
function isUsable<T extends { status: string; expires_at: Date }>(inv: T | null): inv is T {
  return Boolean(inv && inv.status === "PENDING" && inv.expires_at.getTime() > Date.now());
}

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await getSessionUser();
  const inv = user
    ? await withScope({ userId: user.id }, (tx) => lookupInvitation(tx, token))
    : await db.transaction((tx) => lookupInvitation(tx, token));
  const next = `/invite/${encodeURIComponent(token)}`;
  const valid = isUsable(inv);

  return (
    <div className="min-h-dvh">
      <header className="px-6 h-16 flex items-center"><span className="flex items-center gap-2.5"><Monogram /><Wordmark className="text-[15px]" /></span></header>
      <main className="mx-auto max-w-md px-6 pt-10">
        {!valid ? (
          <Notice tone="warning" title="Invitation unavailable">
            This invitation link is invalid, expired, or has already been used. Ask your administrator for a new link.
          </Notice>
        ) : (
          <>
            <h1 className="text-[28px] mb-2">Join {inv.org_name}</h1>
            <p className="text-muted mb-6">
              You&rsquo;ve been invited as <strong className="text-ink font-medium">{humanize(inv.role)}</strong>. This
              invitation is for <strong className="text-ink font-medium">{inv.email}</strong>.
            </p>
            <Card className="p-6">
              {user ? (
                user.email.toLowerCase() === inv.email.toLowerCase() ? (
                  <AcceptForm token={token} />
                ) : (
                  <Notice tone="warning" title="Different account">
                    You&rsquo;re signed in as {user.email}. Sign out and sign in as {inv.email} to accept.
                  </Notice>
                )
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Link className={buttonClass("primary")} href={`/sign-up?next=${encodeURIComponent(next)}`}>Create account</Link>
                  <Link className={buttonClass("secondary")} href={`/sign-in?next=${encodeURIComponent(next)}`}>Sign in</Link>
                </div>
              )}
            </Card>
          </>
        )}
      </main>
    </div>
  );
}
