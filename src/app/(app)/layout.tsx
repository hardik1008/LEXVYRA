import { requireOrgContext } from "@/server/tenancy/context";
import { hasPermission } from "@/server/permissions/policy";
import { NAV } from "@/components/shell/nav-config";
import { Sidebar } from "@/components/shell/sidebar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireOrgContext();
  const items = NAV.filter((n) => n.permission === null || hasPermission(ctx.role, n.permission)).map(
    ({ href, label, icon, group }) => ({ href, label, icon, group }),
  );
  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-surface focus:px-3 focus:py-2 focus:rounded-md focus:shadow-pop">
        Skip to content
      </a>
      <Sidebar
        key={`nav-${ctx.orgId}` /* remount on org switch: clears any client state from the previous org */}
        items={items}
        orgs={ctx.memberships.map((m) => ({ orgId: m.orgId, name: m.name, role: m.role }))}
        activeOrgId={ctx.orgId}
        user={{ name: ctx.user.name, email: ctx.user.email }}
        role={ctx.role}
      />
      <main id="main" key={`main-${ctx.orgId}`} className="lg:pl-[240px]">
        <div className="mx-auto max-w-[1120px] px-5 sm:px-8 py-8 sm:py-10">{children}</div>
      </main>
    </div>
  );
}
