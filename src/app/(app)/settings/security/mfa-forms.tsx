"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

type Step = { kind: "idle" } | { kind: "setup"; uri: string; backupCodes: string[] } | { kind: "done"; backupCodes?: string[] };

function BackupCodes({ codes }: { codes: string[] }) {
  return (
    <div className="rounded-md border border-line bg-sunken/50 p-4">
      <p className="text-[13px] font-medium mb-1">Backup codes</p>
      <p className="text-xs text-muted mb-3">Store these somewhere safe. Each one signs you in once if you lose your device. They are shown only now.</p>
      <ul className="grid grid-cols-2 gap-1.5 font-mono text-[13px]">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
    </div>
  );
}

export function EnableMfa() {
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (step.kind !== "setup") return;
    QRCode.toString(step.uri, { type: "svg", margin: 1, width: 176, errorCorrectionLevel: "M" }).then(setQr, () => setQr(null));
  }, [step]);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setPending(true); setError(null);
    const res = await authClient.twoFactor.enable({ password });
    setPending(false);
    if (res.error || !res.data || !("totpURI" in res.data) || !res.data.totpURI) return setError(res.error?.status === 400 ? "Incorrect password." : "Two-step verification could not be set up.");
    setPassword("");
    setStep({ kind: "setup", uri: res.data.totpURI, backupCodes: res.data.backupCodes ?? [] });
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (step.kind !== "setup") return;
    setPending(true); setError(null);
    const res = await authClient.twoFactor.verifyTotp({ code: code.replace(/\s+/g, "") });
    setPending(false);
    if (res.error) return setError("That code is not valid. Check the time on your device and try again.");
    setStep({ kind: "done", backupCodes: step.backupCodes });
  }

  if (step.kind === "done") {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-[14px] text-forest">Two-step verification is on. You will be asked for a code when you sign in.</p>
        {step.backupCodes?.length ? <BackupCodes codes={step.backupCodes} /> : null}
        <div><Button variant="secondary" onClick={() => window.location.reload()}>Done</Button></div>
      </div>
    );
  }
  if (step.kind === "setup") {
    const secret = new URL(step.uri).searchParams.get("secret") ?? "";
    return (
      <form onSubmit={verify} className="flex flex-col gap-4">
        <p className="text-[14px]">Scan this code with an authenticator app (1Password, Google Authenticator, Microsoft Authenticator, Authy), then enter the six-digit code it shows.</p>
        <div className="flex flex-wrap items-start gap-5">
          {qr ? <div className="rounded-md border border-line bg-white p-2 size-[194px]" aria-label="QR code for your authenticator app" role="img" dangerouslySetInnerHTML={{ __html: qr }} /> : <div className="size-[194px] rounded-md bg-sunken" />}
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted mb-1">Can&apos;t scan? Enter this key manually:</p>
            <p className="font-mono text-[13px] break-all select-all">{secret.replace(/(.{4})/g, "$1 ").trim()}</p>
          </div>
        </div>
        <div className="max-w-xs">
          <Field label="Code from your app" required>{(p) => <Input {...p} value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={7} className="font-mono tracking-widest" />}</Field>
        </div>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        <div><Button type="submit" loading={pending}>Verify and turn on</Button></div>
      </form>
    );
  }
  return (
    <form onSubmit={start} className="flex flex-col gap-4 max-w-sm">
      <Field label="Confirm your password" required>{(p) => <Input {...p} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      <div><Button type="submit" loading={pending}>Set up authenticator app</Button></div>
    </form>
  );
}

export function ManageMfa() {
  const [password, setPassword] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"codes" | "disable" | null>(null);

  async function regenerate() {
    setPending("codes"); setError(null);
    const res = await authClient.twoFactor.generateBackupCodes({ password });
    setPending(null);
    if (res.error || !res.data) return setError("Incorrect password.");
    setCodes(res.data.backupCodes); setPassword("");
  }
  async function disable() {
    if (!window.confirm("Turn off two-step verification? Your account will be protected by your password alone.")) return;
    setPending("disable"); setError(null);
    const res = await authClient.twoFactor.disable({ password });
    setPending(null);
    if (res.error) return setError("Incorrect password.");
    window.location.reload();
  }
  return (
    <div className="flex flex-col gap-4">
      {codes && <BackupCodes codes={codes} />}
      <div className="max-w-sm"><Field label="Confirm your password" required>{(p) => <Input {...p} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field></div>
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={!password} loading={pending === "codes"} onClick={regenerate}>New backup codes</Button>
        <Button variant="danger" disabled={!password} loading={pending === "disable"} onClick={disable}>Turn off</Button>
      </div>
    </div>
  );
}
