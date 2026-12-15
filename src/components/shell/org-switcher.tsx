"use client";

import { DropdownMenu } from "radix-ui";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { useTransition } from "react";
import { switchOrganizationAction } from "@/app/(app)/shell-actions";

export interface OrgOption { orgId: string; name: string; role: string }

export function OrgSwitcher({ orgs, activeOrgId }: { orgs: OrgOption[]; activeOrgId: string }) {
  const [pending, start] = useTransition();
  const active = orgs.find((o) => o.orgId === activeOrgId);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="w-full flex items-center gap-2.5 rounded-md border border-line bg-surface px-2.5 h-10 text-left hover:border-line-strong data-[state=open]:border-line-strong"
        aria-label={`Organisation: ${active?.name ?? ""}. Switch organisation`}
        disabled={pending}
      >
        <span className="size-6 rounded bg-forest-50 text-forest text-[11px] font-semibold flex items-center justify-center shrink-0">
          {active?.name.slice(0, 1).toUpperCase()}
        </span>
        <span className="flex-1 min-w-0 truncate text-[13px] font-medium">{active?.name}</span>
        <ChevronsUpDown className="size-3.5 text-muted" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={6} className="z-50 min-w-[220px] rounded-md border border-line bg-surface p-1 shadow-pop">
          <DropdownMenu.Label className="px-2 py-1.5 text-[11px] uppercase tracking-[0.08em] text-faint">Organisations</DropdownMenu.Label>
          {orgs.map((o) => (
            <DropdownMenu.Item
              key={o.orgId}
              onSelect={() => o.orgId !== activeOrgId && start(() => switchOrganizationAction(o.orgId))}
              className="flex items-center gap-2 rounded px-2 py-1.5 text-[13px] outline-none data-[highlighted]:bg-sunken cursor-pointer"
            >
              <span className="flex-1 truncate">{o.name}</span>
              {o.orgId === activeOrgId && <Check className="size-3.5 text-forest" aria-label="Active" />}
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item asChild className="flex items-center gap-2 rounded px-2 py-1.5 text-[13px] outline-none data-[highlighted]:bg-sunken cursor-pointer">
            <a href="/welcome"><Plus className="size-3.5" aria-hidden /> New organisation</a>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
