"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "@/lib/safe-redirect";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Card } from "@/components/ui/primitives";

export function AuthForm({ mode, googleEnabled, emailEnabled = false, next }: { mode: "sign-in" | "sign-up"; googleEnabled: boolean; emailEnabled?: boolean; next?: string }) {
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const [checkEmail, setCheckEmail] = useState(false);
  const [pending, setPending] = useState(false);
  const [values, setValues] = useState({ name: "", email: "", password: "" });
  const destination = safeNext(next, mode === "sign-up" ? "/welcome" : "/home");
  const signUp = mode === "sign-up";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const res = signUp
      ? await authClient.signUp.email({ name: values.name.trim(), email: values.email.trim(), password: values.password, callbackURL: destination })
      : await authClient.signIn.email({ email: values.email.trim(), password: values.password, callbackURL: destination });
    if (res.error) {
      setPending(false);
      const status = res.error.status;
      setError(
        status === 429
          ? "Too many attempts. Please wait a minute and try again."
          : status === 403
            ? "Confirm your email address first. We've sent you a new confirmation link."
          : signUp
            ? res.error.message ?? "We couldn't create your account."
            : "Incorrect email or password.",
      );
      return;
    }
    // With verification enforced, sign-up returns no session until the email is confirmed.
    if (signUp && emailEnabled && !(res.data as { token?: string | null } | null)?.token) {
      setPending(false);
      setCheckEmail(true);
      return;
    }
    // Accounts with MFA get a pending second-factor challenge instead of a session.
    if ((res.data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
      router.push(`/two-factor?next=${encodeURIComponent(destination)}`);
      return;
    }
    // Full navigation so every server component re-reads the new session.
    window.location.assign(destination);
  }

  async function google() {
    setPending(true);
    await authClient.signIn.social({ provider: "google", callbackURL: destination });
  }

  if (checkEmail) {
    return (
      <div>
        <h1 className="text-[26px] mb-1.5">Check your email</h1>
        <p className="text-muted mb-6">We sent a confirmation link to <span className="text-ink">{values.email.trim()}</span>. Open it to finish creating your account. The link expires in 24 hours.</p>
        <Link href="/sign-in" className="text-forest font-medium hover:underline text-[13px]">Back to sign in</Link>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-[26px] mb-1.5">{signUp ? "Create your account" : "Sign in"}</h1>
      <p className="text-muted mb-6">
        {signUp ? "Start a secure legal workspace for your organisation." : "Welcome back to your legal workspace."}
      </p>
      <Card className="p-6">
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate={false}>
          {signUp && (
            <Field label="Full name" required>
              {(p) => (
                <Input {...p} name="name" autoComplete="name" maxLength={120} value={values.name} onChange={(e) => setValues({ ...values, name: e.target.value })} />
              )}
            </Field>
          )}
          <Field label="Work email" required>
            {(p) => (
              <Input {...p} name="email" type="email" autoComplete="email" maxLength={254} value={values.email} onChange={(e) => setValues({ ...values, email: e.target.value })} />
            )}
          </Field>
          <Field label="Password" required hint={signUp ? "At least 12 characters." : undefined}>
            {(p) => (
              <Input
                {...p}
                name="password"
                type="password"
                autoComplete={signUp ? "new-password" : "current-password"}
                minLength={signUp ? 12 : undefined}
                maxLength={128}
                value={values.password}
                onChange={(e) => setValues({ ...values, password: e.target.value })}
              />
            )}
          </Field>
          {error && (
            <p role="alert" className="text-[13px] text-danger bg-danger-50 border border-danger/20 rounded-md px-3 py-2">
              {error}
            </p>
          )}
          {!signUp && emailEnabled && (
            <Link href="/forgot-password" className="text-[13px] text-forest hover:underline -mt-2 self-end">Forgot password?</Link>
          )}
          <Button type="submit" loading={pending} className="w-full mt-1">
            {signUp ? "Create account" : "Sign in"}
          </Button>
        </form>
        {googleEnabled && (
          <>
            <div className="flex items-center gap-3 my-5 text-xs text-faint" aria-hidden>
              <span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" />
            </div>
            <Button variant="secondary" className="w-full" onClick={google} disabled={pending}>
              Continue with Google
            </Button>
          </>
        )}
      </Card>
      <p className="text-center text-[13px] text-muted mt-5">
        {signUp ? "Already have an account? " : "New to LEXVYRA? "}
        <Link
          className="text-forest font-medium hover:underline"
          href={`${signUp ? "/sign-in" : "/sign-up"}${next ? `?next=${encodeURIComponent(destination)}` : ""}`}
        >
          {signUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}
