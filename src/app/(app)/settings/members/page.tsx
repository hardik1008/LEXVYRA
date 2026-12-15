import type { Metadata } from "next";
import Link from "next/link";
import { loadPage } from "@/server/page";
import { listMembers, listPendingInvitations } from "@/server/domain/organizations";
import { canAssignRole, hasPermission, ROLES } from "@/server/permissions/policy";
import { Badge, Card, PageHeader, SectionTitle, Table, td, th } from "@/components/ui/primitives";
import { Forbidden } from "@/components/forbidden";
import { formatDate, humanize } from "@/lib/format";
import { InviteForm, RevokeInvite, RevokeMember, RoleSelect } from "../settings-forms";

export const metadata: Metadata = { title: "Members" };

const ROLE_HELP: Record<string, string> = {
  OWNER: "Full administration, approval policies and the audit log. No automatic access to restricted or confidential content.",
  ADMIN: "Members, settings, company profile and entities; reads policies and the audit log. No automatic access to restricted or confidential content.",
  LEGAL_ADMIN: "Runs the legal function: policies, playbooks, confidential content, verification.",
  LAWYER: "Matters, documents, confidential content, knowledge verification, approvals.",
  LEGAL_OPERATIONS: "Matters, documents, obligations and approvals, without organisation-wide confidential access.",
  MEMBER: "Business user: opens matters, requests approvals, asks VYRA; sees internal content and matters they join.",
  VIEWER: "Read-only access to internal content and matters they are added to.",
  EXTERNAL_COUNSEL: "Only the specific matters and documents shared with them, until access expires.",
};

export default async function Members() {
  const page = await loadPage("members.read", async (tx, a) => ({ members: await listMembers(tx, a.orgId), invites: hasPermission(a.role, "members.manage") ? await listPendingInvitations(tx, a.orgId) : [] }));
  if (!page.allowed) return <Forbidden what="members" />;
  const { ctx, data } = page;
  const manage = hasPermission(ctx.role, "members.manage");
  const assignable = ROLES.filter((r) => canAssignRole(ctx.role, r));
  const loc = { locale: ctx.org.defaultLocale, timeZone: ctx.org.defaultTimezone };
  return (
    <>
      <PageHeader eyebrow={<Link href="/settings" className="hover:text-ink">Settings</Link>} title="Members" description={`${data.members.length} active member${data.members.length === 1 ? "" : "s"}. Roles grant capabilities; confidentiality and matter participation decide what content each person sees.`} />
      {manage && (
        <Card className="p-5 mb-8">
          <SectionTitle>Invite someone</SectionTitle>
          <InviteForm roles={assignable} />
        </Card>
      )}
      <Table label="Members">
        <thead><tr><th className={th}>Member</th><th className={th}>Role</th><th className={th}>Joined</th>{manage && <th className={th}><span className="sr-only">Actions</span></th>}</tr></thead>
        <tbody>
          {data.members.map((m) => {
            const editable = manage && m.userId !== ctx.user.id && (m.role !== "OWNER" || ctx.role === "OWNER");
            return (
              <tr key={m.id}>
                <td className={td}><p className="font-medium">{m.name}{m.userId === ctx.user.id && <span className="text-muted font-normal"> (you)</span>}</p><p className="text-xs text-muted">{m.email}</p></td>
                <td className={td}>{editable ? <RoleSelect id={m.id} role={m.role} roles={assignable} /> : <Badge>{humanize(m.role)}</Badge>}</td>
                <td className={td}>{formatDate(m.createdAt, loc)}</td>
                {manage && <td className={`${td} text-right`}>{editable && <RevokeMember id={m.id} name={m.name} />}</td>}
              </tr>
            );
          })}
        </tbody>
      </Table>
      {manage && data.invites.length > 0 && (
        <section className="mt-8" aria-labelledby="pending">
          <SectionTitle id="pending">Pending invitations</SectionTitle>
          <Table label="Pending invitations">
            <thead><tr><th className={th}>Email</th><th className={th}>Role</th><th className={th}>Invited by</th><th className={th}>Expires</th><th className={th}><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{data.invites.map((i) => (
              <tr key={i.id}><td className={td}>{i.email}</td><td className={td}>{humanize(i.role)}</td><td className={td}>{i.inviterName}</td><td className={td}>{formatDate(i.expiresAt, loc)}</td><td className={`${td} text-right`}><RevokeInvite id={i.id} /></td></tr>
            ))}</tbody>
          </Table>
        </section>
      )}
      <section className="mt-10" aria-labelledby="roles">
        <SectionTitle id="roles">What each role can do</SectionTitle>
        <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-3 text-[13.5px]">
          {ROLES.map((r) => <div key={r}><dt className="font-medium">{humanize(r)}</dt><dd className="text-muted">{ROLE_HELP[r]}</dd></div>)}
        </dl>
      </section>
    </>
  );
}
