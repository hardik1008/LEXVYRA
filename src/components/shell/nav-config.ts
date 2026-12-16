import type { Permission } from "@/server/permissions/policy";

export type NavIcon =
  | "home" | "search" | "vyra" | "matters" | "vault" | "approvals" | "obligations" | "spend"
  | "entities" | "playbooks" | "knowledge" | "research" | "reports" | "settings";

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  permission: Permission | null;
  group: "work" | "company" | "admin";
}

export const NAV: NavItem[] = [
  { href: "/home", label: "Home", icon: "home", permission: null, group: "work" },
  { href: "/search", label: "Search", icon: "search", permission: null, group: "work" },
  { href: "/vyra", label: "VYRA", icon: "vyra", permission: "vyra.use", group: "work" },
  { href: "/matters", label: "Matters", icon: "matters", permission: "matters.read", group: "work" },
  { href: "/vault", label: "Contracts & Vault", icon: "vault", permission: "documents.read", group: "work" },
  { href: "/approvals", label: "Approvals", icon: "approvals", permission: "approvals.read", group: "work" },
  { href: "/obligations", label: "Obligations", icon: "obligations", permission: "obligations.read", group: "work" },
  { href: "/spend", label: "Counsel spend", icon: "spend", permission: "spend.read", group: "work" },
  { href: "/entities", label: "Entities", icon: "entities", permission: "entities.read", group: "company" },
  { href: "/playbooks", label: "Playbooks", icon: "playbooks", permission: "playbooks.read", group: "company" },
  { href: "/knowledge", label: "Knowledge", icon: "knowledge", permission: "memory.read", group: "company" },
  { href: "/research", label: "Jurisdictions", icon: "research", permission: "jurisdictions.read", group: "company" },
  { href: "/reports", label: "Reports", icon: "reports", permission: "audit.read", group: "admin" },
  { href: "/settings", label: "Settings", icon: "settings", permission: null, group: "admin" },
];
