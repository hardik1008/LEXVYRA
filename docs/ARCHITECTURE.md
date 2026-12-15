# Architecture

LEXVYRA is a **security-first modular monolith**: one Next.js application, one PostgreSQL database, strict module boundaries inside the codebase. This keeps deployment simple and auditable while the domain stabilises.

## Layers

```
Browser ──► Next.js App Router (React Server Components, Server Actions)
              │  src/app/**            pages: loadPage(permission, fn)
              │                        mutations: formMutation / orgAction
              ▼
           Domain services            src/server/domain/*  (tx, actor, input)
              │  re-check permissions (policy.ts), validate (zod), audit
              ▼
           Data access                Drizzle ORM, withScope() transaction
              │  set_config(app.user_id, app.org_id) per transaction
              ▼
           PostgreSQL 16              RLS on every tenant table, triggers for immutability,
                                      append-only audit, CHECK constraints
           Storage provider           src/server/storage (local FS adapter)
           AI provider                src/server/ai (Anthropic adapter, optional)
```

## Request flow (mutation)

1. A client form posts to a Server Action.
2. `orgAction` resolves the session and **active membership** from the database (the organisation cookie is only a preference and is validated), checks the RBAC permission (denials are audited), validates input with zod, then opens a scoped transaction.
3. The domain function re-checks fine-grained access (ABAC: classification, participation, grants, expiry), performs the change, and writes an audit event in the same transaction.
4. Errors map to safe messages; unexpected errors are logged with redaction and never shown.

## Modules

| Module | Responsibility |
| --- | --- |
| `auth/` | better-auth configuration (email/password, optional Google, DB rate limits, no cookie cache) |
| `tenancy/` | Session user, active organisation, membership validation |
| `permissions/` | `policy.ts` (pure RBAC/ABAC), `access-sql.ts` (identical rules as SQL predicates) |
| `db/` | Schema, pool, `withScope` |
| `domain/organizations` | Organisations, invitations, memberships |
| `domain/company` | Profile, settings, entities, relationships, jurisdictions |
| `domain/matters` | Matters, participants, tasks, notes, events |
| `domain/documents` + `storage/` | Upload pipeline, versions, grants, holds, recovery |
| `domain/playbooks` | Versioned playbooks and positions |
| `domain/policy-engine` + `approvals` | Declarative policy evaluation, routing, decisions |
| `domain/memory` | Company knowledge with provenance and conflicts |
| `domain/obligations` | Deadlines and outcomes |
| `domain/vyra` + `ai/` | Retrieval, prompt assembly, provider call, citation validation, execution records |
| `domain/reports` | Metrics and audit log reads |

## Document upload pipeline

`STAGING → INTEGRITY_CHECK → METADATA_COMMIT → AVAILABLE` (or `INTEGRITY_FAILED`). Bytes are validated (extension allowlist + magic bytes), written to a staging area, read back and hashed, promoted, then committed. `reconcileUploads` resumes or fails interrupted uploads; downloads re-hash and mark `INTEGRITY_FAILED` on mismatch rather than serving altered bytes.

## VYRA orchestration

identity & organisation → permission (`vyra.use`) → single supported intent (company knowledge Q&A) → retrieval filtered in SQL by the user's read rights, then ranked → prompt with untrusted records escaped inside a data block → provider (if configured) → citation validation → execution record `AWAITING_REVIEW` → human review. With no provider the execution is recorded as `BLOCKED` and the matched records are shown.

## Key decisions

See [DECISION_LOG.md](DECISION_LOG.md).
