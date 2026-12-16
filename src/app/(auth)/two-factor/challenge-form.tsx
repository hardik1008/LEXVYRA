"use client";

import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Card } from "@/components/ui/primitives";

export function TwoFactorChallenge({ destination }: { destination: string }) {
  const [mode, setMode] = useState<"totp" | "backup">("totp");
  const [code, setCode] = useState("");
  const [trust, setTrust] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const value = code.replace(/\s+/g, "");
    const res = mode === "totp"
      ? await authClient.twoFactor.verifyTotp({ code: value, trustDevice: trust })
      : await authClient.twoFactor.verifyBackupCode({ code: value, trustDevice: trust });
    if (res.error) {
      setPending(false);
      const code = (res.error as { code?: string }).code;
      setError(res.error.status === 429 ? "Too many attempts. Wait a minute and try again."
        : code === "ACCOUNT_TEMPORARILY_LOCKED" ? "Too many failed attempts. Your account is temporarily locked; try again later."
        : code === "INVALID_TWO_FACTOR_COOKIE" ? "Your sign-in expired. Sign in again."
        : mode === "totp" ? "That code is not valid. Check your authenticator app's clock and try again." : "That backup code is not valid or was already used.");
      return;
    }
    window.location.assign(destination);
  }

  return (
    <div>
      <h1 className="text-[26px] mb-1.5">Two-step verification</h1>
      <p className="text-muted mb-6">{mode === "totp" ? "Enter the six-digit code from your authenticator app." : "Enter one of your backup codes. Each code works once."}</p>
      <Card className="p-6">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label={mode === "totp" ? "Authentication code" : "Backup code"} required>
            {(p) => <Input {...p} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" inputMode={mode === "totp" ? "numeric" : "text"}
              maxLength={mode === "totp" ? 7 : 24} autoFocus className="font-mono tracking-widest" />}
          </Field>
          <label className="flex items-center gap-2 text-[13px] text-ink-2">
            <input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} className="size-4 accent-forest" />
            Trust this device for 30 days
          </label>
          {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
          <Button type="submit" loading={pending} className="w-full">Verify</Button>
        </form>
      </Card>
      <p className="text-center text-[13px] text-muted mt-5">
        <button type="button" className="text-forest font-medium hover:underline" onClick={() => { setMode(mode === "totp" ? "backup" : "totp"); setCode(""); setError(null); }}>
          {mode === "totp" ? "Use a backup code instead" : "Use your authenticator app"}
        </button>
        {" · "}
        <Link href="/sign-in" className="text-forest font-medium hover:underline">Back to sign in</Link>
      </p>
    </div>
  );
}
