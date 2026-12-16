/**
 * Authorisation model: RBAC permission bundles + attribute-based rules.
 *
 * This module is PURE (no I/O) so every rule is unit-testable. Database
 * queries mirror these rules as SQL predicates in `access-sql.ts`; tests assert
 * both agree.
 *
 * Deny by default. Roles are starting bundles, not universal grants: OWNER and
 * ADMIN do NOT automatically see CONFIDENTIAL or RESTRICTED legal content.
 */

export const ROLES = [
  "OWNER",
  "ADMIN",
  "LEGAL_ADMIN",
  "LAWYER",
  "LEGAL_OPERATIONS",
  "MEMBER",
  "VIEWER",
  "EXTERNAL_COUNSEL",
] as const;
export type Role = (typeof ROLES)[number];

export const CLASSIFICATIONS = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];

export const PERMISSIONS = [
  "org.manage",
  "members.read",
  "members.manage",
  "company.read",
  "company.manage",
  "entities.read",
  "entities.manage",
  "jurisdictions.read",
  "playbooks.read",
  "playbooks.edit",
  "playbooks.activate",
  "policies.read",
  "policies.edit",
  "policies.activate",
  "approvals.request",
  "approvals.read",
  "memory.read",
  "memory.write",
  "memory.verify",
  "matters.read",
  "matters.create",
  "documents.read",
  "documents.upload",
  "documents.hold",
  "obligations.read",
  "obligations.manage",
  "vyra.use",
  "reviews.run",
  "reviews.decide",
  "spend.read",
  "spend.manage",
  "audit.read",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const LEGAL_CORE: Permission[] = [
  "company.read",
  "entities.read",
  "entities.manage",
  "jurisdictions.read",
  "playbooks.read",
  "playbooks.edit",
  "policies.read",
  "approvals.request",
  "approvals.read",
  "memory.read",
  "memory.write",
  "matters.read",
  "matters.create",
  "documents.read",
  "documents.upload",
  "obligations.read",
  "obligations.manage",
  "vyra.use",
  "members.read",
];

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  OWNER: new Set<Permission>([
    "org.manage",
    "members.read",
    "members.manage",
    "company.read",
    "company.manage",
    "entities.read",
    "entities.manage",
    "jurisdictions.read",
    "playbooks.read",
    "policies.read",
    "policies.edit",
    "policies.activate",
    "approvals.request",
    "approvals.read",
    "memory.read",
    "memory.write",
    "memory.verify",
    "matters.read",
    "matters.create",
    "documents.read",
    "documents.upload",
    "obligations.read",
    "obligations.manage",
    "vyra.use",
    "spend.read",
    "audit.read",
  ]),
  ADMIN: new Set<Permission>([
    "org.manage",
    "members.read",
    "members.manage",
    "company.read",
    "company.manage",
    "entities.read",
    "entities.manage",
    "jurisdictions.read",
    "playbooks.read",
    "policies.read",
    "approvals.read",
    "memory.read",
    "matters.read",
    "documents.read",
    "obligations.read",
    "audit.read",
  ]),
  LEGAL_ADMIN: new Set<Permission>([
    ...LEGAL_CORE,
    "company.manage",
    "playbooks.activate",
    "policies.edit",
    "policies.activate",
    "memory.verify",
    "documents.hold",
    "reviews.run",
    "reviews.decide",
    "spend.read",
    "spend.manage",
    "audit.read",
  ]),
  LAWYER: new Set<Permission>([...LEGAL_CORE, "memory.verify", "reviews.run", "reviews.decide", "spend.read"]),
  LEGAL_OPERATIONS: new Set<Permission>([...LEGAL_CORE.filter((p) => p !== "playbooks.edit"), "reviews.run", "spend.read", "spend.manage"]),
  MEMBER: new Set<Permission>([
    "company.read",
    "entities.read",
    "jurisdictions.read",
    "playbooks.read",
    "approvals.request",
    "approvals.read",
    "memory.read",
    "matters.read",
    "matters.create",
    "documents.read",
    "documents.upload",
    "obligations.read",
    "vyra.use",
  ]),
  VIEWER: new Set<Permission>([
    "company.read",
    "entities.read",
    "jurisdictions.read",
    "matters.read",
    "documents.read",
    "obligations.read",
    "approvals.read",
  ]),
  // External counsel: matter-scoped only. No organisation-wide permissions.
  EXTERNAL_COUNSEL: new Set<Permission>(["matters.read", "documents.read", "documents.upload", "approvals.read"]),
};

/** Roles whose members may read CONFIDENTIAL (never RESTRICTED) material organisation-wide. */
export const CONFIDENTIAL_READER_ROLES: readonly Role[] = ["LEGAL_ADMIN", "LAWYER"];

/** Roles that may be invited by a member holding `members.manage`. OWNER can only be granted by an OWNER. */
export function canAssignRole(actor: Role, target: Role): boolean {
  if (!ROLE_PERMISSIONS[actor].has("members.manage")) return false;
  if (target === "OWNER") return actor === "OWNER";
  return true;
}

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export interface Actor {
  userId: string;
  role: Role;
}

/* ------------------------------------------------------------------ matters */

export interface MatterAccessFacts {
  classification: Classification;
  createdBy: string;
  /** The actor's participation, if any. */
  participation?: { role: "LEAD" | "CONTRIBUTOR" | "OBSERVER" | "EXTERNAL"; accessExpiresAt: Date | null } | null;
}

function activeParticipation(p: MatterAccessFacts["participation"], now: Date) {
  return Boolean(p && (p.accessExpiresAt === null || p.accessExpiresAt > now));
}

export function canReadMatter(actor: Actor, m: MatterAccessFacts, now = new Date()): boolean {
  if (!hasPermission(actor.role, "matters.read")) return false;
  const participant = activeParticipation(m.participation, now);
  if (actor.role === "EXTERNAL_COUNSEL") return participant;
  if (participant) return true;
  switch (m.classification) {
    case "PUBLIC":
    case "INTERNAL":
      return true;
    case "CONFIDENTIAL":
      return CONFIDENTIAL_READER_ROLES.includes(actor.role);
    case "RESTRICTED":
      return false;
  }
}

/** Editing a matter (status, details, tasks, notes) requires LEAD/CONTRIBUTOR participation. */
export function canEditMatter(actor: Actor, m: MatterAccessFacts, now = new Date()): boolean {
  if (!canReadMatter(actor, m, now)) return false;
  if (actor.role === "VIEWER") return false;
  const p = m.participation;
  return Boolean(p && activeParticipation(p, now) && (p.role === "LEAD" || p.role === "CONTRIBUTOR"));
}

/** Managing participants requires LEAD participation (never implied by org role). */
export function canManageMatterParticipants(actor: Actor, m: MatterAccessFacts, now = new Date()): boolean {
  if (actor.role === "EXTERNAL_COUNSEL" || actor.role === "VIEWER") return false;
  const p = m.participation;
  return Boolean(p && activeParticipation(p, now) && p.role === "LEAD");
}

/* ---------------------------------------------------------------- documents */

export interface DocumentAccessFacts {
  classification: Classification;
  createdBy: string;
  grant?: { access: "READ" | "EDIT"; expiresAt: Date | null } | null;
}

function activeGrant(g: DocumentAccessFacts["grant"], now: Date) {
  return Boolean(g && (g.expiresAt === null || g.expiresAt > now));
}

/**
 * Document access never derives from matter links (linking must not broaden
 * access). Access = creator, explicit unexpired grant, or classification rule.
 */
export function canReadDocument(actor: Actor, d: DocumentAccessFacts, now = new Date()): boolean {
  if (!hasPermission(actor.role, "documents.read")) return false;
  if (d.createdBy === actor.userId) return true;
  if (activeGrant(d.grant, now)) return true;
  if (actor.role === "EXTERNAL_COUNSEL") return false;
  switch (d.classification) {
    case "PUBLIC":
    case "INTERNAL":
      return true;
    case "CONFIDENTIAL":
      return CONFIDENTIAL_READER_ROLES.includes(actor.role);
    case "RESTRICTED":
      return false;
  }
}

export function canEditDocument(actor: Actor, d: DocumentAccessFacts, now = new Date()): boolean {
  if (!canReadDocument(actor, d, now)) return false;
  if (!hasPermission(actor.role, "documents.upload")) return false;
  if (d.createdBy === actor.userId) return true;
  return Boolean(d.grant && activeGrant(d.grant, now) && d.grant.access === "EDIT");
}

/** Only the creator or a LEGAL_ADMIN with document access may share a document further. */
export function canShareDocument(actor: Actor, d: DocumentAccessFacts, now = new Date()): boolean {
  if (actor.role === "EXTERNAL_COUNSEL") return false;
  if (d.createdBy === actor.userId) return true;
  return actor.role === "LEGAL_ADMIN" && canReadDocument(actor, d, now);
}

/* ------------------------------------------------------------------- memory */

export function canReadClassified(actor: Actor, classification: Classification, createdBy: string): boolean {
  if (actor.role === "EXTERNAL_COUNSEL") return false;
  if (createdBy === actor.userId) return true;
  switch (classification) {
    case "PUBLIC":
    case "INTERNAL":
      return true;
    case "CONFIDENTIAL":
      return CONFIDENTIAL_READER_ROLES.includes(actor.role);
    case "RESTRICTED":
      return false;
  }
}

export class AuthorizationError extends Error {
  constructor(message = "You do not have access to this resource.") {
    super(message);
    this.name = "AuthorizationError";
  }
}
