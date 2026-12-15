/**
 * LEXVYRA relational schema.
 *
 * Conventions
 * - Every organisation-owned table has a non-null `org_id` and is protected by
 *   PostgreSQL row-level security (see drizzle/0001_security.sql).
 * - Timestamps are stored in UTC (`timestamptz`).
 * - Identity tables (user/session/account/verification/rate_limit) follow the
 *   better-auth core schema and are not tenant scoped.
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () => ts("updated_at").notNull().defaultNow();

/* ------------------------------------------------------------------ */
/* Identity (better-auth core schema)                                  */
/* ------------------------------------------------------------------ */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/* ------------------------------------------------------------------ */
/* Enumerations                                                        */
/* ------------------------------------------------------------------ */

export const roleEnum = pgEnum("member_role", [
  "OWNER",
  "ADMIN",
  "LEGAL_ADMIN",
  "LAWYER",
  "LEGAL_OPERATIONS",
  "MEMBER",
  "VIEWER",
  "EXTERNAL_COUNSEL",
]);
export const membershipStatusEnum = pgEnum("membership_status", ["ACTIVE", "SUSPENDED", "REVOKED"]);
export const invitationStatusEnum = pgEnum("invitation_status", ["PENDING", "ACCEPTED", "REVOKED"]);
export const classificationEnum = pgEnum("classification", [
  "PUBLIC",
  "INTERNAL",
  "CONFIDENTIAL",
  "RESTRICTED",
]);
export const auditResultEnum = pgEnum("audit_result", ["SUCCESS", "DENIED", "FAILURE"]);

/* ------------------------------------------------------------------ */
/* Tenancy                                                             */
/* ------------------------------------------------------------------ */

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  defaultTimezone: text("default_timezone").notNull().default("UTC"),
  defaultLocale: text("default_locale").notNull().default("en-GB"),
  defaultCurrency: char("default_currency", { length: 3 }).notNull().default("USD"),
  dataRegion: text("data_region"),
  onboardingCompletedAt: ts("onboarding_completed_at"),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: roleEnum("role").notNull(),
    status: membershipStatusEnum("status").notNull().default("ACTIVE"),
    title: text("title"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    revokedAt: ts("revoked_at"),
    revokedBy: text("revoked_by").references(() => user.id),
  },
  (t) => [
    uniqueIndex("memberships_org_user_uq").on(t.orgId, t.userId),
    index("memberships_user_idx").on(t.userId),
  ],
);

export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: roleEnum("role").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    status: invitationStatusEnum("status").notNull().default("PENDING"),
    invitedBy: text("invited_by")
      .notNull()
      .references(() => user.id),
    expiresAt: ts("expires_at").notNull(),
    acceptedBy: text("accepted_by").references(() => user.id),
    acceptedAt: ts("accepted_at"),
    createdAt: createdAt(),
  },
  (t) => [index("invitations_org_idx").on(t.orgId)],
);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id"),
    action: text("action").notNull(),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id"),
    result: auditResultEnum("result").notNull(),
    metadata: jsonb("metadata").$type<Record<string, string | number | boolean | null>>(),
    requestId: text("request_id"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_org_created_idx").on(t.orgId, t.createdAt)],
);

/* ------------------------------------------------------------------ */
/* Company intelligence                                                */
/* ------------------------------------------------------------------ */

export const companyProfiles = pgTable("company_profiles", {
  orgId: uuid("org_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  legalName: text("legal_name"),
  tradingName: text("trading_name"),
  registrationNumber: text("registration_number"),
  headquartersJurisdiction: text("headquarters_jurisdiction"),
  industry: text("industry"),
  website: text("website"),
  description: text("description"),
  fiscalYearEndMonth: integer("fiscal_year_end_month"),
  version: integer("version").notNull().default(1),
  updatedBy: text("updated_by").references(() => user.id),
  updatedAt: updatedAt(),
});

export const entityStatusEnum = pgEnum("entity_status", ["ACTIVE", "DORMANT", "IN_LIQUIDATION", "DISSOLVED"]);
export const entityRelationshipEnum = pgEnum("entity_relationship_type", [
  "SUBSIDIARY",
  "BRANCH",
  "JOINT_VENTURE",
  "AFFILIATE",
]);

export const corporateEntities = pgTable(
  "corporate_entities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    legalName: text("legal_name").notNull(),
    entityType: text("entity_type").notNull(),
    jurisdictionCode: text("jurisdiction_code").notNull(),
    registrationNumber: text("registration_number"),
    taxIdentifier: text("tax_identifier"),
    status: entityStatusEnum("status").notNull().default("ACTIVE"),
    incorporationDate: date("incorporation_date"),
    registeredAddress: text("registered_address"),
    isPrimary: boolean("is_primary").notNull().default(false),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("entities_org_idx").on(t.orgId)],
);

export const entityRelationships = pgTable(
  "entity_relationships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    parentEntityId: uuid("parent_entity_id")
      .notNull()
      .references(() => corporateEntities.id, { onDelete: "cascade" }),
    childEntityId: uuid("child_entity_id")
      .notNull()
      .references(() => corporateEntities.id, { onDelete: "cascade" }),
    relationshipType: entityRelationshipEnum("relationship_type").notNull(),
    ownershipPercentage: numeric("ownership_percentage", { precision: 5, scale: 2 }),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("entity_rel_uq").on(t.parentEntityId, t.childEntityId)],
);

/* ------------------------------------------------------------------ */
/* Jurisdiction registry (platform controlled; tenant read-only)       */
/* ------------------------------------------------------------------ */

export const jurisdictionLevelEnum = pgEnum("jurisdiction_level", ["COUNTRY", "SUBDIVISION", "SUPRANATIONAL"]);
export const packStatusEnum = pgEnum("jurisdiction_pack_status", [
  "DRAFT",
  "IN_REVIEW",
  "VALIDATED",
  "SUSPENDED",
  "RETIRED",
]);

export const jurisdictions = pgTable("jurisdictions", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  level: jurisdictionLevelEnum("level").notNull(),
  parentCode: text("parent_code"),
  createdAt: createdAt(),
});

export const jurisdictionPacks = pgTable("jurisdiction_packs", {
  id: uuid("id").primaryKey().defaultRandom(),
  jurisdictionCode: text("jurisdiction_code")
    .notNull()
    .references(() => jurisdictions.code),
  legalDomain: text("legal_domain").notNull(),
  title: text("title").notNull(),
  scope: text("scope").notNull(),
  status: packStatusEnum("status").notNull().default("DRAFT"),
  permittedWorkflows: text("permitted_workflows").array().notNull().default(sql`'{}'::text[]`),
  knownLimitations: text("known_limitations"),
  effectiveFrom: date("effective_from"),
  lastVerifiedAt: ts("last_verified_at"),
  reviewerName: text("reviewer_name"),
  reviewerQualification: text("reviewer_qualification"),
  version: integer("version").notNull().default(1),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* ------------------------------------------------------------------ */
/* Playbooks                                                           */
/* ------------------------------------------------------------------ */

export const versionStatusEnum = pgEnum("version_status", ["DRAFT", "ACTIVE", "SUPERSEDED"]);

export const playbooks = pgTable(
  "playbooks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    contractType: text("contract_type").notNull(),
    description: text("description"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    archivedAt: ts("archived_at"),
  },
  (t) => [index("playbooks_org_idx").on(t.orgId)],
);

export const playbookVersions = pgTable(
  "playbook_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    playbookId: uuid("playbook_id")
      .notNull()
      .references(() => playbooks.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    status: versionStatusEnum("status").notNull().default("DRAFT"),
    changeSummary: text("change_summary"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    activatedBy: text("activated_by").references(() => user.id),
    activatedAt: ts("activated_at"),
    supersededAt: ts("superseded_at"),
  },
  (t) => [uniqueIndex("playbook_version_uq").on(t.playbookId, t.versionNumber)],
);

export const playbookPositions = pgTable(
  "playbook_positions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    versionId: uuid("version_id")
      .notNull()
      .references(() => playbookVersions.id, { onDelete: "cascade" }),
    clauseType: text("clause_type").notNull(),
    preferredPosition: text("preferred_position").notNull(),
    fallbackPosition: text("fallback_position"),
    walkAwayPosition: text("walk_away_position"),
    guidance: text("guidance"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("playbook_positions_version_idx").on(t.versionId)],
);

/* ------------------------------------------------------------------ */
/* Approval policies & requests                                        */
/* ------------------------------------------------------------------ */

export const approvalTriggerEnum = pgEnum("approval_trigger", [
  "CONTRACT_EXECUTION",
  "MATTER_CLOSURE",
  "EXTERNAL_DOCUMENT_SHARE",
  "OUTSIDE_COUNSEL_ENGAGEMENT",
  "SETTLEMENT",
  "GENERAL",
]);
export const approvalRequestStatusEnum = pgEnum("approval_request_status", [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
]);
export const approvalDecisionEnum = pgEnum("approval_decision", ["APPROVE", "REJECT"]);

export const approvalPolicies = pgTable("approval_policies", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  trigger: approvalTriggerEnum("trigger").notNull(),
  description: text("description"),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id),
  createdAt: createdAt(),
  archivedAt: ts("archived_at"),
});

export const approvalPolicyVersions = pgTable(
  "approval_policy_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    policyId: uuid("policy_id")
      .notNull()
      .references(() => approvalPolicies.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    status: versionStatusEnum("status").notNull().default("DRAFT"),
    /** Typed, declarative policy definition validated by zod. Never executed as code. */
    definition: jsonb("definition").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    activatedBy: text("activated_by").references(() => user.id),
    activatedAt: ts("activated_at"),
    supersededAt: ts("superseded_at"),
  },
  (t) => [uniqueIndex("policy_version_uq").on(t.policyId, t.versionNumber)],
);

export const approvalRequests = pgTable(
  "approval_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    policyVersionId: uuid("policy_version_id")
      .notNull()
      .references(() => approvalPolicyVersions.id),
    matterId: uuid("matter_id").references(() => matters.id),
    title: text("title").notNull(),
    summary: text("summary"),
    /** Typed facts the policy conditions are evaluated against. */
    facts: jsonb("facts").notNull(),
    /** Snapshot of the resolved approver requirements at request time. */
    requirements: jsonb("requirements").notNull(),
    status: approvalRequestStatusEnum("status").notNull().default("PENDING"),
    requestedBy: text("requested_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    resolvedAt: ts("resolved_at"),
  },
  (t) => [index("approval_requests_org_status_idx").on(t.orgId, t.status)],
);

export const approvalDecisions = pgTable(
  "approval_decisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    requestId: uuid("request_id")
      .notNull()
      .references(() => approvalRequests.id, { onDelete: "cascade" }),
    policyVersionId: uuid("policy_version_id")
      .notNull()
      .references(() => approvalPolicyVersions.id),
    approverUserId: text("approver_user_id")
      .notNull()
      .references(() => user.id),
    approverRole: roleEnum("approver_role").notNull(),
    decision: approvalDecisionEnum("decision").notNull(),
    reason: text("reason").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("approval_decision_uq").on(t.requestId, t.approverUserId)],
);

/* ------------------------------------------------------------------ */
/* Company memory                                                      */
/* ------------------------------------------------------------------ */

export const provenanceEnum = pgEnum("memory_provenance", [
  "USER_PROVIDED",
  "DOCUMENT_EXTRACTED",
  "HUMAN_VERIFIED",
  "AI_INFERRED",
  "SYSTEM_DERIVED",
]);
export const memoryStatusEnum = pgEnum("memory_status", ["UNVERIFIED", "VERIFIED", "DISPUTED", "SUPERSEDED"]);
export const memoryKindEnum = pgEnum("memory_kind", ["FACT", "PREFERENCE"]);
export const conflictStatusEnum = pgEnum("conflict_status", ["OPEN", "RESOLVED"]);

export const memoryRecords = pgTable(
  "memory_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: memoryKindEnum("kind").notNull(),
    subjectKey: text("subject_key").notNull(),
    statement: text("statement").notNull(),
    provenance: provenanceEnum("provenance").notNull(),
    status: memoryStatusEnum("status").notNull().default("UNVERIFIED"),
    classification: classificationEnum("classification").notNull().default("INTERNAL"),
    sourceReference: text("source_reference"),
    sourcePassage: text("source_passage"),
    sourceDocumentId: uuid("source_document_id").references(() => documents.id),
    effectiveDate: date("effective_date"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    verifiedBy: text("verified_by").references(() => user.id),
    verifiedAt: ts("verified_at"),
    supersededById: uuid("superseded_by_id"),
    supersededAt: ts("superseded_at"),
  },
  (t) => [index("memory_org_subject_idx").on(t.orgId, t.subjectKey)],
);

export const memoryConflicts = pgTable("memory_conflicts", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  subjectKey: text("subject_key").notNull(),
  existingRecordId: uuid("existing_record_id")
    .notNull()
    .references(() => memoryRecords.id, { onDelete: "cascade" }),
  incomingRecordId: uuid("incoming_record_id")
    .notNull()
    .references(() => memoryRecords.id, { onDelete: "cascade" }),
  status: conflictStatusEnum("status").notNull().default("OPEN"),
  keptRecordId: uuid("kept_record_id"),
  resolutionNote: text("resolution_note"),
  resolvedBy: text("resolved_by").references(() => user.id),
  resolvedAt: ts("resolved_at"),
  createdAt: createdAt(),
});

/* ------------------------------------------------------------------ */
/* Matters                                                             */
/* ------------------------------------------------------------------ */

export const matterStatusEnum = pgEnum("matter_status", ["INTAKE", "OPEN", "ON_HOLD", "CLOSED"]);
export const priorityEnum = pgEnum("priority", ["LOW", "NORMAL", "HIGH", "URGENT"]);
export const participantRoleEnum = pgEnum("participant_role", ["LEAD", "CONTRIBUTOR", "OBSERVER", "EXTERNAL"]);
export const taskStatusEnum = pgEnum("task_status", ["TODO", "DONE"]);

export const matters = pgTable(
  "matters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    reference: text("reference").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    matterType: text("matter_type").notNull(),
    status: matterStatusEnum("status").notNull().default("INTAKE"),
    priority: priorityEnum("priority").notNull().default("NORMAL"),
    classification: classificationEnum("classification").notNull().default("RESTRICTED"),
    jurisdictionCode: text("jurisdiction_code").references(() => jurisdictions.code),
    entityId: uuid("entity_id").references(() => corporateEntities.id),
    counterparty: text("counterparty"),
    dueDate: date("due_date"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    closedAt: ts("closed_at"),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    uniqueIndex("matters_org_reference_uq").on(t.orgId, t.reference),
    index("matters_org_status_idx").on(t.orgId, t.status),
  ],
);

export const matterParticipants = pgTable(
  "matter_participants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    matterId: uuid("matter_id")
      .notNull()
      .references(() => matters.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: participantRoleEnum("role").notNull(),
    accessExpiresAt: ts("access_expires_at"),
    addedBy: text("added_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("matter_participant_uq").on(t.matterId, t.userId),
    index("matter_participant_user_idx").on(t.orgId, t.userId),
  ],
);

export const matterTasks = pgTable(
  "matter_tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    matterId: uuid("matter_id")
      .notNull()
      .references(() => matters.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    assigneeUserId: text("assignee_user_id").references(() => user.id),
    dueDate: date("due_date"),
    status: taskStatusEnum("status").notNull().default("TODO"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    completedAt: ts("completed_at"),
    completedBy: text("completed_by").references(() => user.id),
  },
  (t) => [index("matter_tasks_matter_idx").on(t.matterId)],
);

export const matterNotes = pgTable(
  "matter_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    matterId: uuid("matter_id")
      .notNull()
      .references(() => matters.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    authorUserId: text("author_user_id")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [index("matter_notes_matter_idx").on(t.matterId)],
);

export const matterEvents = pgTable(
  "matter_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    matterId: uuid("matter_id")
      .notNull()
      .references(() => matters.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id").references(() => user.id),
    eventType: text("event_type").notNull(),
    summary: text("summary").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("matter_events_matter_idx").on(t.matterId, t.createdAt)],
);

/* ------------------------------------------------------------------ */
/* Documents                                                           */
/* ------------------------------------------------------------------ */

export const documentStatusEnum = pgEnum("document_status", ["AVAILABLE", "ARCHIVED", "DELETION_PENDING"]);
export const versionLifecycleEnum = pgEnum("document_version_status", [
  "UPLOAD_REQUESTED",
  "VALIDATING",
  "STAGING",
  "INTEGRITY_CHECK",
  "METADATA_COMMIT",
  "AVAILABLE",
  "REJECTED",
  "UPLOAD_FAILED",
  "INTEGRITY_FAILED",
  "RECOVERY_REQUIRED",
  "QUARANTINED",
]);
export const grantAccessEnum = pgEnum("document_access", ["READ", "EDIT"]);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    documentType: text("document_type").notNull(),
    classification: classificationEnum("classification").notNull().default("RESTRICTED"),
    status: documentStatusEnum("status").notNull().default("AVAILABLE"),
    currentVersionId: uuid("current_version_id"),
    legalHold: boolean("legal_hold").notNull().default(false),
    legalHoldReason: text("legal_hold_reason"),
    legalHoldSetBy: text("legal_hold_set_by").references(() => user.id),
    legalHoldSetAt: ts("legal_hold_set_at"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: ts("archived_at"),
  },
  (t) => [index("documents_org_idx").on(t.orgId, t.status)],
);

export const documentVersions = pgTable(
  "document_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    status: versionLifecycleEnum("status").notNull().default("UPLOAD_REQUESTED"),
    storageKey: text("storage_key").notNull().unique(),
    storageProvider: text("storage_provider").notNull(),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    sha256: char("sha256", { length: 64 }),
    changeNote: text("change_note"),
    failureReason: text("failure_reason"),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    availableAt: ts("available_at"),
    lastIntegrityCheckAt: ts("last_integrity_check_at"),
  },
  (t) => [uniqueIndex("document_version_uq").on(t.documentId, t.versionNumber)],
);

export const documentAccessGrants = pgTable(
  "document_access_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    access: grantAccessEnum("access").notNull(),
    expiresAt: ts("expires_at"),
    grantedBy: text("granted_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("document_grant_uq").on(t.documentId, t.userId),
    index("document_grant_user_idx").on(t.orgId, t.userId),
  ],
);

export const matterDocuments = pgTable(
  "matter_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    matterId: uuid("matter_id")
      .notNull()
      .references(() => matters.id, { onDelete: "cascade" }),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    linkedBy: text("linked_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("matter_document_uq").on(t.matterId, t.documentId)],
);

/* ------------------------------------------------------------------ */
/* Obligations                                                         */
/* ------------------------------------------------------------------ */

export const obligationStatusEnum = pgEnum("obligation_status", ["OPEN", "COMPLETED", "WAIVED"]);
export const obligationTypeEnum = pgEnum("obligation_type", [
  "CONTRACTUAL",
  "RENEWAL",
  "REGULATORY",
  "CORPORATE_FILING",
  "INTERNAL",
]);

export const obligations = pgTable(
  "obligations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    obligationType: obligationTypeEnum("obligation_type").notNull(),
    matterId: uuid("matter_id").references(() => matters.id, { onDelete: "set null" }),
    entityId: uuid("entity_id").references(() => corporateEntities.id, { onDelete: "set null" }),
    ownerUserId: text("owner_user_id").references(() => user.id),
    dueDate: date("due_date").notNull(),
    reminderDaysBefore: integer("reminder_days_before").notNull().default(14),
    status: obligationStatusEnum("status").notNull().default("OPEN"),
    classification: classificationEnum("classification").notNull().default("INTERNAL"),
    completionNote: text("completion_note"),
    completedBy: text("completed_by").references(() => user.id),
    completedAt: ts("completed_at"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [index("obligations_org_due_idx").on(t.orgId, t.status, t.dueDate)],
);

/* ------------------------------------------------------------------ */
/* AI runtime (VYRA)                                                   */
/* ------------------------------------------------------------------ */

export const aiExecutionStatusEnum = pgEnum("ai_execution_status", [
  "RECEIVED",
  "BLOCKED",
  "RUNNING",
  "AWAITING_REVIEW",
  "COMPLETED",
  "FAILED",
]);

export const aiExecutions = pgTable(
  "ai_executions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    workflow: text("workflow").notNull(),
    status: aiExecutionStatusEnum("status").notNull().default("RECEIVED"),
    provider: text("provider"),
    model: text("model"),
    promptVersion: text("prompt_version").notNull(),
    question: text("question").notNull(),
    answer: text("answer"),
    /** IDs of memory records / documents supplied as context. No content. */
    contextRefs: jsonb("context_refs").$type<{ type: string; id: string; status?: string }[]>().notNull(),
    citedRefs: jsonb("cited_refs").$type<string[]>(),
    validation: text("validation"),
    blockedReason: text("blocked_reason"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    latencyMs: integer("latency_ms"),
    errorCode: text("error_code"),
    reviewStatus: text("review_status").notNull().default("UNREVIEWED"),
    reviewedBy: text("reviewed_by").references(() => user.id),
    reviewedAt: ts("reviewed_at"),
    createdAt: createdAt(),
    completedAt: ts("completed_at"),
  },
  (t) => [index("ai_exec_org_user_idx").on(t.orgId, t.userId, t.createdAt)],
);
