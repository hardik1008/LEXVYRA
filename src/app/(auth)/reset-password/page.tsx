import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "../password-forms";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  if (!token || error || !/^[A-Za-z0-9_-]{10,200}$/.test(token)) {
    return (
      <div>
        <h1 className="text-[26px] mb-1.5">Link invalid or expired</h1>
        <p className="text-muted mb-6">Reset links work once and expire after 30 minutes.</p>
        <Link href="/forgot-password" className="text-forest font-medium hover:underline text-[13px]">Request a new link</Link>
      </div>
    );
  }
  return <ResetPasswordForm token={token} />;
}
