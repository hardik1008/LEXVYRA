import type { Metadata } from "next";
import Link from "next/link";
import { capabilities } from "@/server/env";
import { ForgotPasswordForm } from "../password-forms";

export const metadata: Metadata = { title: "Reset password" };

export default function Page() {
  if (!capabilities.emailDelivery) {
    return (
      <div>
        <h1 className="text-[26px] mb-1.5">Password reset is unavailable</h1>
        <p className="text-muted mb-6">This deployment has no email delivery configured, so reset links cannot be sent. Ask an administrator of your organisation for help.</p>
        <Link href="/sign-in" className="text-forest font-medium hover:underline text-[13px]">Back to sign in</Link>
      </div>
    );
  }
  return <ForgotPasswordForm />;
}
