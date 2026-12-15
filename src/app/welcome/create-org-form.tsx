"use client";

import { keepValuesOnSubmit } from "@/lib/use-keep-values";
import { useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { createOrganizationAction } from "./actions";

const CURRENCIES = ["USD", "EUR", "GBP", "INR", "SGD", "AUD", "CAD", "JPY", "CHF", "AED", "HKD", "NZD", "ZAR", "BRL", "SEK", "NOK", "DKK"];

export function CreateOrgForm() {
  const [state, action, pending] = useActionState(createOrganizationAction, null);
  const [tz, setTz] = useState("UTC");
  const [locale, setLocale] = useState("en-GB");
  const [zones, setZones] = useState<string[]>(["UTC"]);
  useEffect(() => {
    // Browser-detected defaults; the user can change them. Runs after hydration.
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
    /* eslint-disable react-hooks/set-state-in-effect */
    setZones(Array.from(new Set(["UTC", ...all])));
    if (detected) setTz(detected);
    if (navigator.language) setLocale(navigator.language);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  const fe = state && !state.ok ? state.fieldErrors : undefined;

  return (
    <form action={action} onSubmit={keepValuesOnSubmit(action)} className="flex flex-col gap-4">
      <Field label="Organisation name" required error={fe?.name}>
        {(p) => <Input {...p} name="name" maxLength={120} autoComplete="organization" placeholder="e.g. Northwind Holdings" />}
      </Field>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Default time zone" required error={fe?.defaultTimezone}>
          {(p) => (
            <Select {...p} name="defaultTimezone" value={tz} onChange={(e) => setTz(e.target.value)}>
              {zones.map((z) => (
                <option key={z} value={z}>{z.replaceAll("_", " ")}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Reporting currency" required error={fe?.defaultCurrency}>
          {(p) => (
            <Select {...p} name="defaultCurrency" defaultValue="USD">
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <input type="hidden" name="defaultLocale" value={locale} />
      {state && !state.ok && !fe && <p role="alert" className="text-[13px] text-danger">{state.error}</p>}
      <Button type="submit" loading={pending} className="self-start mt-1">Create organisation</Button>
    </form>
  );
}
