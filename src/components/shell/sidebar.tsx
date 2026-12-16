"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BookOpenCheck, Briefcase, Building2, CalendarClock, CheckSquare, FileLock2, Globe2, House,
  Library, LineChart, Menu, Receipt, Search, Settings, Sparkles, X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import type { NavIcon, NavItem } from "./nav-config";
import { Monogram, Wordmark } from "@/components/brand";
import { OrgSwitcher, type OrgOption } from "./org-switcher";
import { UserMenu } from "./user-menu";

const ICONS: Record<NavIcon, React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>> = {
  home: House, search: Search, vyra: Sparkles, matters: Briefcase, vault: FileLock2, approvals: CheckSquare,
  obligations: CalendarClock, spend: Receipt, entities: Building2, playbooks: BookOpenCheck, knowledge: Library,
  research: Globe2, reports: LineChart, settings: Settings,
};
const GROUP_LABEL = { work: "Work", company: "Company", admin: "Administration" } as const;

interface Props {
  items: Omit<NavItem, "permission">[];
  orgs: OrgOption[];
  activeOrgId: string;
  user: { name: string; email: string };
  role: string;
}

function NavList({ items, onNavigate }: { items: Props["items"]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const groups = (["work", "company", "admin"] as const).map((g) => ({ g, items: items.filter((i) => i.group === g) }));
  return (
    <nav aria-label="Primary" className="flex flex-col gap-5">
      {groups.filter((x) => x.items.length).map(({ g, items }) => (
        <div key={g}>
          <p className="px-3 mb-1 text-[10.5px] font-medium uppercase tracking-[0.1em] text-faint">{GROUP_LABEL[g]}</p>
          <ul className="flex flex-col gap-px">
            {items.map((item) => {
              const Icon = ICONS[item.icon];
              const active = pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-3 h-8 text-[13.5px] transition-colors",
                      active ? "bg-forest-50 text-forest font-medium" : "text-ink-2 hover:bg-sunken",
                    )}
                  >
                    <Icon className="size-[15px] shrink-0" aria-hidden />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar(props: Props) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const body = (
    <>
      <div className="px-3 pt-4 pb-3">
        <OrgSwitcher orgs={props.orgs} activeOrgId={props.activeOrgId} />
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-4"><NavList items={props.items} onNavigate={() => setOpen(false)} /></div>
      <div className="border-t border-line p-2"><UserMenu user={props.user} role={props.role} /></div>
    </>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="lg:hidden sticky top-0 z-30 h-14 flex items-center justify-between px-4 border-b border-line bg-canvas/95 backdrop-blur">
        <Link href="/home" className="flex items-center gap-2"><Monogram size={24} /><Wordmark className="text-[13px]" /></Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open navigation"
          aria-expanded={open}
          className="size-9 inline-flex items-center justify-center rounded-md hover:bg-sunken"
        >
          <Menu className="size-5" aria-hidden />
        </button>
      </div>
      {open && (
        <div className="lg:hidden fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-ink/25" onClick={() => setOpen(false)} />
          <aside className="absolute left-0 top-0 bottom-0 w-[280px] max-w-[85vw] bg-canvas border-r border-line flex flex-col shadow-pop">
            <div className="h-14 flex items-center justify-between px-4 border-b border-line">
              <span className="flex items-center gap-2"><Monogram size={24} /><Wordmark className="text-[13px]" /></span>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close navigation" className="size-9 inline-flex items-center justify-center rounded-md hover:bg-sunken">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            {body}
          </aside>
        </div>
      )}
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-[240px] flex-col border-r border-line bg-canvas z-20">
        <Link href="/home" className="h-14 flex items-center gap-2.5 px-5 border-b border-line">
          <Monogram size={24} /><Wordmark className="text-[13px]" />
        </Link>
        {body}
      </aside>
    </>
  );
}
