# Database schema

PostgreSQL 16, managed with Drizzle (`src/server/db/schema.ts`, migrations in `drizzle/`).

## Roles

| Role | Use | Privileges |
| --- | --- | --- |
| `lexvyra_owner` | Migrations, reference data | Owns all objects |
| `lexvyra_app` | Runtime | DML on tenant tables only; SELECT-only on jurisdictions; SELECT/INSERT on audit; NOBYPASSRLS |

## Migrations

| File | Contents |
| --- | --- |
| `0000_init.sql` | Tables, enums, indexes (generated) |
| `0001_security.sql` | `app_org_id()`/`app_user_id()`, grants, RLS policies (FORCE), audit append-only trigger, version/position/document/legal-hold guard triggers, CHECK constraints, partial unique indexes |
| `0002_invitation_lookup.sql` | Token-scoped invitation lookup without BYPASSRLS |

## Tables

| Group | Tables | Notes |
| --- | --- | --- |
| Auth (better-auth) | `user`, `session`, `account`, `verification`, `rate_limit` | Global (not tenant data) |
| Tenancy | `organizations`, `memberships`, `invitations` | Invitations store `token_hash` only |
| Audit | `audit_events` | Append-only; metadata, never content |
| Company | `company_profiles` (versioned), `corporate_entities`, `entity_relationships` | One primary entity per org (partial unique index) |
| Reference | `jurisdictions` (250 rows: ISO 3166-1 + EU), `jurisdiction_packs` (0 rows) | Platform-wide, read-only for the app |
| Governance | `playbooks`, `playbook_versions`, `playbook_positions`, `approval_policies`, `approval_policy_versions` | One ACTIVE version per parent; activated versions immutable |
| Approvals | `approval_requests` (facts + requirements snapshot), `approval_decisions` | Decisions record approver role at decision time |
| Knowledge | `memory_records`, `memory_conflicts` | Provenance, status, source, supersession chain |
| Matters | `matters`, `matter_participants`, `matter_tasks`, `matter_notes`, `matter_events` | Reference `M-YYYY-NNNN` per org; optimistic `version` |
| Documents | `documents`, `document_versions`, `document_access_grants`, `matter_documents` | Version lifecycle enum, SHA-256, storage key; legal hold fields |
| Operations | `obligations` | Owner, due date, reminder window, outcome |
| AI | `ai_executions` | Workflow, prompt version, provider/model, context IDs, cited refs, validation, tokens, latency, review |

Every tenant table carries `org_id` with an index and a `tenant_isolation` RLS policy.
