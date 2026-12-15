"use client";

import { DropdownMenu } from "radix-ui";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { humanize, initials } from "@/lib/format";

export function UserMenu({ user, role }: { user: { name: string; email: string }; role: string }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="w-full flex items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-sunken" aria-label="Account menu">
        <span className="size-7 rounded-full bg-ink text-canvas text-[11px] font-medium flex items-center justify-center shrink-0">{initials(user.name)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">{user.name}</span>
          <span className="block truncate text-[11.5px] text-muted">{humanize(role)}</span>
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content side="top" align="start" sideOffset={6} className="z-50 min-w-[220px] rounded-md border border-line bg-surface p-1 shadow-pop">
          <div className="px-2 py-1.5 text-[12px] text-muted truncate">{user.email}</div>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item asChild className="block rounded px-2 py-1.5 text-[13px] outline-none data-[highlighted]:bg-sunken cursor-pointer">
            <Link href="/settings">Settings</Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item
            onSelect={async () => {
              await authClient.signOut();
              window.location.replace("/sign-in");
            }}
            className="block rounded px-2 py-1.5 text-[13px] outline-none data-[highlighted]:bg-sunken cursor-pointer"
          >
            Sign out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
