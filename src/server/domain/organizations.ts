import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/server/db/client";
import { setOrgScope } from "@/server/db/scope";
import { companyProfiles, invitations, memberships, organizations, user } from "@/server/db/schema";
import { audit } from "@/server/audit/audit";
import { UserError } from "@/server/actions";
import { AuthorizationError, canAssignRole, hasPermission, ROLES, type Role } from "@/server/permissions/policy";

export const INVITATION_TTL_DAYS = 7;

export const createOrgSchema = z.object({
  name: z.string().trim().min(2, "Enter at least 2 characters.").max(120),
  defaultTimezone: z.string().trim().refine(isValidTimeZone, "Choose a valid time zone."),
  defaultCurrency: z.string().trim().regex(/^[A-Z]{3}$/, "Use a three-letter ISO 4217 code, e.g. USD."),
  defaultLocale: z.string().trim().refine(isValidLocale, "Choose a valid locale."),
});

export function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
export function isValidLocale(l: string) {
  try {
    return Intl.getCanonicalLocales(l).length === 1;
  } catch {
    return false;
  }
}

export function slugify(name: string) {
  return (
    name
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "org"
  );
}

export function hashToken(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Creates an organisation with the creator as OWNER. Caller's tx must have app.user_id set. */
export async function createOrganization(tx: Tx, userId: string, input: z.infer<typeof createOrgSchema>) {
  const id = crypto.randomUUID();
  await setOrgScope(tx, id);
  const slug = `${slugify(input.name)}-${id.slice(0, 6)}`;
  await tx.insert(organizations).values({
    id,
    name: input.name,
    slug,
    defaultTimezone: input.defaultTimezone,
    defaultCurrency: input.defaultCurrency,
    defaultLocale: input.defaultLocale,
    createdBy: userId,
  });
  await tx.insert(memberships).values({ orgId: id, userId, role: "OWNER" });
  await tx.insert(companyProfiles).values({ orgId: id, updatedBy: userId });
  await audit(tx, { orgId: id, actorUserId: userId, action: "organization.create", resourceType: "organization", resourceId: id });
  return { id, slug };
}

export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
  role: z.enum(ROLES),
});

export async function createInvitation(tx: Tx, actor: { userId: string; role: Role; orgId: string }, input: z.infer<typeof inviteSchema>) {
  if (!canAssignRole(actor.role, input.role)) throw new AuthorizationError("You cannot invite members with this role.");
  const [existing] = await tx
    .select({ n: count() })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(and(eq(memberships.orgId, actor.orgId), eq(memberships.status, "ACTIVE"), sql`lower(${user.email}) = ${input.email}`));
  if (existing.n > 0) throw new UserError("That person is already a member of this organisation.");

  // Revoke any previous pending invitation for the same email, then issue a fresh one.
  await tx
    .update(invitations)
    .set({ status: "REVOKED" })
    .where(and(eq(invitations.orgId, actor.orgId), eq(invitations.email, input.email), eq(invitations.status, "PENDING")));

  const token = randomBytes(32).toString("base64url");
  const [inv] = await tx
    .insert(invitations)
    .values({
      orgId: actor.orgId,
      email: input.email,
      role: input.role,
      tokenHash: hashToken(token),
      invitedBy: actor.userId,
      expiresAt: new Date(Date.now() + INVITATION_TTL_DAYS * 86_400_000),
    })
    .returning({ id: invitations.id });
  await audit(tx, {
    orgId: actor.orgId,
    actorUserId: actor.userId,
    action: "invitation.create",
    resourceType: "invitation",
    resourceId: inv.id,
    metadata: { role: input.role },
  });
  // The raw token is returned exactly once and never stored.
  return { id: inv.id, token };
}

export async function revokeInvitation(tx: Tx, actor: { userId: string; role: Role; orgId: string }, invitationId: string) {
  if (!hasPermission(actor.role, "members.manage")) throw new AuthorizationError();
  const res = await tx
    .update(invitations)
    .set({ status: "REVOKED" })
    .where(and(eq(invitations.id, invitationId), eq(invitations.orgId, actor.orgId), eq(invitations.status, "PENDING")))
    .returning({ id: invitations.id });
  if (res.length === 0) throw new UserError("This invitation is no longer pending.");
  await audit(tx, { orgId: actor.orgId, actorUserId: actor.userId, action: "invitation.revoke", resourceType: "invitation", resourceId: invitationId });
}

export type InvitationLookup = {
  id: string;
  org_id: string;
  org_name: string;
  email: string;
  role: Role;
  status: "PENDING" | "ACCEPTED" | "REVOKED";
  expires_at: Date;
};

export async function lookupInvitation(tx: Tx, token: string): Promise<InvitationLookup | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const res = await tx.execute(sql`select * from find_invitation_by_token_hash(${hashToken(token)})`);
  const row = res.rows[0] as InvitationLookup | undefined;
  if (!row) return null;
  return { ...row, expires_at: new Date(row.expires_at) };
}

/** Accept an invitation. Requires the secret token AND a matching account email. */
export async function acceptInvitation(tx: Tx, user: { id: string; email: string }, token: string) {
  const inv = await lookupInvitation(tx, token);
  if (!inv || inv.status !== "PENDING") throw new UserError("This invitation is invalid or has already been used.");
  if (inv.expires_at.getTime() < Date.now()) throw new UserError("This invitation has expired. Ask for a new one.");
  if (inv.email.toLowerCase() !== user.email.toLowerCase())
    throw new UserError(`This invitation was issued to a different email address. Sign in with that account to accept it.`);

  await setOrgScope(tx, inv.org_id);
  const [existing] = await tx
    .select()
    .from(memberships)
    .where(and(eq(memberships.orgId, inv.org_id), eq(memberships.userId, user.id)));
  if (existing && existing.status === "ACTIVE") throw new UserError("You are already a member of this organisation.");
  if (existing) {
    await tx
      .update(memberships)
      .set({ status: "ACTIVE", role: inv.role, revokedAt: null, revokedBy: null, updatedAt: new Date() })
      .where(eq(memberships.id, existing.id));
  } else {
    await tx.insert(memberships).values({ orgId: inv.org_id, userId: user.id, role: inv.role });
  }
  await tx
    .update(invitations)
    .set({ status: "ACCEPTED", acceptedBy: user.id, acceptedAt: new Date() })
    .where(eq(invitations.id, inv.id));
  await audit(tx, { orgId: inv.org_id, actorUserId: user.id, action: "invitation.accept", resourceType: "invitation", resourceId: inv.id, metadata: { role: inv.role } });
  return { orgId: inv.org_id };
}

async function activeOwnerCount(tx: Tx, orgId: string) {
  const [r] = await tx
    .select({ n: count() })
    .from(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.role, "OWNER"), eq(memberships.status, "ACTIVE")));
  return r.n;
}

export async function changeMemberRole(tx: Tx, actor: { userId: string; role: Role; orgId: string }, membershipId: string, role: Role) {
  const [m] = await tx.select().from(memberships).where(and(eq(memberships.id, membershipId), eq(memberships.orgId, actor.orgId)));
  if (!m) throw new AuthorizationError();
  if (!canAssignRole(actor.role, role)) throw new AuthorizationError("You cannot assign this role.");
  if (m.role === "OWNER" && actor.role !== "OWNER") throw new AuthorizationError("Only an owner can change another owner's role.");
  if (m.role === "OWNER" && role !== "OWNER" && (await activeOwnerCount(tx, actor.orgId)) <= 1)
    throw new UserError("An organisation must keep at least one active owner.");
  await tx.update(memberships).set({ role, updatedAt: new Date() }).where(eq(memberships.id, m.id));
  await audit(tx, { orgId: actor.orgId, actorUserId: actor.userId, action: "membership.role_change", resourceType: "membership", resourceId: m.id, metadata: { from: m.role, to: role } });
}

export async function revokeMembership(tx: Tx, actor: { userId: string; role: Role; orgId: string }, membershipId: string) {
  if (!hasPermission(actor.role, "members.manage")) throw new AuthorizationError();
  const [m] = await tx.select().from(memberships).where(and(eq(memberships.id, membershipId), eq(memberships.orgId, actor.orgId)));
  if (!m || m.status !== "ACTIVE") throw new UserError("This membership is not active.");
  if (m.role === "OWNER" && actor.role !== "OWNER") throw new AuthorizationError("Only an owner can remove another owner.");
  if (m.role === "OWNER" && (await activeOwnerCount(tx, actor.orgId)) <= 1)
    throw new UserError("An organisation must keep at least one active owner.");
  await tx
    .update(memberships)
    .set({ status: "REVOKED", revokedAt: new Date(), revokedBy: actor.userId, updatedAt: new Date() })
    .where(eq(memberships.id, m.id));
  await audit(tx, { orgId: actor.orgId, actorUserId: actor.userId, action: "membership.revoke", resourceType: "membership", resourceId: m.id });
}

export async function listMembers(tx: Tx, orgId: string) {
  return tx.select({ id: memberships.id, userId: memberships.userId, role: memberships.role, status: memberships.status, createdAt: memberships.createdAt, name: user.name, email: user.email })
    .from(memberships).innerJoin(user, eq(user.id, memberships.userId))
    .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "ACTIVE")))
    .orderBy(user.name);
}

export async function listPendingInvitations(tx: Tx, orgId: string) {
  return tx.select({ id: invitations.id, email: invitations.email, role: invitations.role, expiresAt: invitations.expiresAt, createdAt: invitations.createdAt, inviterName: user.name })
    .from(invitations).innerJoin(user, eq(user.id, invitations.invitedBy))
    .where(and(eq(invitations.orgId, orgId), eq(invitations.status, "PENDING"), sql`${invitations.expiresAt} > now()`))
    .orderBy(desc(invitations.createdAt));
}
