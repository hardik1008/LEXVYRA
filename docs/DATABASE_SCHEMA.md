# Database schema

PostgreSQL 16, managed with Drizzle (`src/server/db/schema.ts`, migrations in `drizzle/`).

## Roles

| Role | Use | Privileges |
| --- | --- | --- |
| `lexvyra_owner` | Migrations, reference data | Owns all objects |
| `lexvyra_app` | Runtime | DML on tenant tables only; SELECT-only on jurisdictions; SELECT/INSERT on audit; NOBYPASSRLS |
| `lexvyra_worker` | Scheduled jobs (`DATABASE_WORKER_URL`) | Column-level grants for reminders and escalations only, with role-specific RLS policies; NOBYPASSRLS |

## Migrations

| File | Contents |
| --- | --- |
| `0000_init.sql` | Tables, enums, indexes (generated) |
| `0001_security.sql` | `app_org_id()`/`app_user_id()`, grants, RLS policies (FORCE), audit append-only trigger, version/position/document/legal-hold guard triggers, CHECK constraints, partial unique indexes |
| `0002_invitation_lookup.sql` | Token-scoped invitation lookup without BYPASSRLS |
| `0003_obligation_reminders.sql` | Reminder tracking columns, worker-role grants and policies |
| `0004_document_parsing.sql` | `lexvyra_secure_tenant_table()` helper; extractions and passages (immutable, full-text index) |
| `0005_contract_review.sql` | Reviews and findings; only decision columns of findings are updatable |
| `0006_approval_sla_delegation.sql` / `0007_…` | Due dates, escalation marker, delegations (only `revoked_at` updatable, self/window CHECKs), one decision per authority, worker grants |
| `0008_two_factor.sql` | Two-factor secrets and encrypted backup codes |
| `0009_entity_governance.sql` | Entity officers and governance records |
| `0010_counsel_spend.sql` | Law firms, invoices (amount/currency CHECKs, reviewer ≠ recorder), matter budgets |

## Tables

| Group | Tables | Notes |
| --- | --- | --- |
| Auth (better-auth) | `user`, `session`, `account`, `verification`, `rate_limit`, `two_factor` | Global (not tenant data) |
| Tenancy | `organizations`, `memberships`, `invitations` | Invitations store `token_hash` only |
| Audit | `audit_events` | Append-only; metadata, never content |
| Company | `company_profiles` (versioned), `corporate_entities`, `entity_relationships`, `entity_officers`, `governance_records` | One primary entity per org (partial unique index) |
| Reference | `jurisdictions` (250 rows: ISO 3166-1 + EU), `jurisdiction_packs` (0 rows) | Platform-wide, read-only for the app |
| Governance | `playbooks`, `playbook_versions`, `playbook_positions`, `approval_policies`, `approval_policy_versions` | One ACTIVE version per parent; activated versions immutable |
| Approvals | `approval_requests` (facts + requirements snapshot, due date, escalation), `approval_decisions`, `approval_delegations` | Decisions record approver role and the authority acted for |
| Knowledge | `memory_records`, `memory_conflicts` | Provenance, status, source, supersession chain |
| Matters | `matters`, `matter_participants`, `matter_tasks`, `matter_notes`, `matter_events` | Reference `M-YYYY-NNNN` per org; optimistic `version` |
| Documents | `documents`, `document_versions`, `document_access_grants`, `matter_documents` | Version lifecycle enum, SHA-256, storage key; legal hold fields |
| Evidence | `document_extractions`, `document_passages` | One current extraction per version; passages immutable with a generated `tsvector` |
| Review | `contract_reviews`, `contract_review_findings` | Findings cite passage ordinals; decisions recorded per finding |
| Spend | `law_firms`, `counsel_invoices`, `matter_budgets` | Amounts in minor units with ISO currency |
| Operations | `obligations` | Owner, due date, reminder window, outcome |
| AI | `ai_executions` | Workflow, prompt version, provider/model, context IDs, cited refs, validation, tokens, latency, review |

Every tenant table carries `org_id` with an index and a `tenant_isolation` RLS policy.
