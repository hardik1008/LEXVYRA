"use client";

import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Card } from "@/components/ui/primitives";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "pending" | "sent" | "error">("idle");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("pending");
    const res = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: "/reset-password" });
    setState(res.error ? "error" : "sent");
  }
  if (state === "sent") {
    return (
      <div>
        <h1 className="text-[26px] mb-1.5">Check your email</h1>
        <p className="text-muted mb-6">If an account exists for <span className="text-ink">{email.trim()}</span>, we sent a link to reset its password. It expires in 30 minutes.</p>
        <Link href="/sign-in" className="text-forest font-medium hover:underline text-[13px]">Back to sign in</Link>
      </div>
    );
  }
  return (
    <div>
      <h1 className="text-[26px] mb-1.5">Reset your password</h1>
      <p className="text-muted mb-6">Enter your account email and we&apos;ll send you a reset link.</p>
      <Card className="p-6">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Work email" required>{(p) => <Input {...p} type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
          {state === "error" && <p role="alert" className="text-[13px] text-danger">We couldn&apos;t send a reset link. Wait a minute and try again.</p>}
          <Button type="submit" loading={state === "pending"} className="w-full">Send reset link</Button>
        </form>
      </Card>
      <p className="text-center text-[13px] text-muted mt-5"><Link href="/sign-in" className="text-forest font-medium hover:underline">Back to sign in</Link></p>
    </div>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [pw, setPw] = useState({ a: "", b: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.a !== pw.b) return setError("The passwords do not match.");
    setPending(true);
    setError(null);
    const res = await authClient.resetPassword({ newPassword: pw.a, token });
    setPending(false);
    if (res.error) return setError(res.error.status === 400 ? "This link is invalid or has expired. Request a new one." : "We couldn't reset your password.");
    setDone(true);
  }
  if (done) {
    return (
      <div>
        <h1 className="text-[26px] mb-1.5">Password updated</h1>
        <p className="text-muted mb-6">All your other sessions were signed out. Sign in with your new password.</p>
        <Link href="/sign-in" className="text-forest font-medium hover:underline text-[13px]">Sign in</Link>
      </div>
    );
  }
  return (
    <div>
      <h1 className="text-[26px] mb-1.5">Choose a new password</h1>
      <p className="text-muted mb-6">At least 12 characters.</p>
      <Card className="p-6">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="New password" required>{(p) => <Input {...p} type="password" autoComplete="new-password" minLength={12} maxLength={128} value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} />}</Field>
          <Field label="Repeat new password" required>{(p) => <Input {...p} type="password" autoComplete="new-password" minLength={12} maxLength={128} value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} />}</Field>
          {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
          <Button type="submit" loading={pending} className="w-full">Update password</Button>
        </form>
      </Card>
    </div>
  );
}
