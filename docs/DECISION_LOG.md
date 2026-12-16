# Decision log

## ADR-001 — Modular monolith on Next.js + PostgreSQL
**Decision:** One Next.js 16 application (App Router, Server Actions) and one PostgreSQL database, organised into domain modules. **Why:** small team, strong consistency, transactional audit, simple deployment. Split services only when a module needs independent scaling.

## ADR-002 — Tenant isolation in the database
**Decision:** Row-level security with FORCE on every tenant table; a non-owner, NOBYPASSRLS runtime role; per-transaction `set_config` scope. **Why:** a missing `WHERE org_id` becomes harmless rather than a breach.

## ADR-003 — Roles do not imply content access
**Decision:** RBAC for capabilities, ABAC for content. OWNER/ADMIN get no implicit access to CONFIDENTIAL or RESTRICTED material. **Why:** legal privilege and need-to-know; administrators manage the system, not every matter.

## ADR-004 — better-auth with database sessions
**Decision:** better-auth (Drizzle adapter), database sessions without cookie cache, DB-backed rate limits. **Why:** open source, self-hosted identity data, immediate revocation.

## ADR-005 — Declarative, typed approval policies
**Decision:** Policies are JSON validated by strict zod schemas over a fixed fact vocabulary; no expressions or code. Activated versions are immutable and requirements are snapshotted per request. **Why:** auditability and no code execution from data.

## ADR-006 — `cacheComponents` disabled
**Decision:** Every page renders per request. **Why:** all screens are tenant- and user-specific; caching risks cross-user leakage and buys little.

## ADR-007 — Provider-neutral AI with Anthropic adapter, off by default
**Decision:** Domain code depends on an `AIProvider` interface. The first adapter uses the official Anthropic SDK (default suggested model `claude-opus-5-5`, server-side refusal fallback where supported). `AI_PROVIDER=none` is the default. **Why:** no surprise spend, testability with injected providers, room for other vendors.

## ADR-008 — Integrity-first document pipeline
**Decision:** Staged writes, SHA-256 with read-back verification, version lifecycle states, re-hash on download, reconciliation. **Why:** legal documents must be provably unaltered.

## ADR-009 — Token-scoped invitation lookup without BYPASSRLS
**Decision:** Replace a SECURITY DEFINER lookup (which FORCE RLS made return nothing) with a SECURITY INVOKER function that sets a transaction-local token-hash scope matched by two narrow SELECT policies. **Why:** keeps every role subject to RLS; knowing a 256-bit token is the only key.

## ADR-010 — Lexical retrieval first
**Decision:** Keyword-overlap ranking over permission-filtered records. **Why:** transparent, no embedding provider or extra data copies; revisit with document parsing (Increment 10).

## ADR-011 — Separate worker role for scheduled jobs
**Decision:** Reminder and escalation jobs connect as `lexvyra_worker`, NOBYPASSRLS, with column-level grants and policies scoped to exactly what each job reads and writes. **Why:** jobs run across organisations without giving any process blanket access.

## ADR-012 — Email features gated on configuration
**Decision:** Verification, password reset and emailed invitations turn on only when SMTP is configured; otherwise the UI says they are unavailable. **Why:** never claim a message was sent when nothing can send it, and no paid provider without owner approval.

## ADR-013 — Immutable passages as the unit of evidence
**Decision:** Extracted text is stored as numbered, immutable passages tied to a hash-verified version; reprocessing creates a new extraction. VYRA answers and contract findings cite passages, and citations are re-checked against permissions when displayed. **Why:** every claim must trace to exact, unchanged source text.

## ADR-014 — Validate model output, fail closed
**Decision:** Contract review output must parse against a strict schema. Citations to passages not supplied are dropped and the assessment is downgraded to UNCLEAR; malformed output marks the review FAILED. **Why:** a confident unsupported finding is worse than none.

## ADR-015 — Delegation keeps four-eyes
**Decision:** Delegations are time-boxed (max 90 days), revocable and never to oneself. A delegate decides on behalf of a named person; one decision per authority and per person; nobody can act for the requester. **Why:** absence cover without weakening segregation of duties.

## ADR-016 — Sequential queries within a transaction
**Decision:** Queries on one transaction client run sequentially (`sequential()` helper), never via `Promise.all`. **Why:** node-postgres deprecates overlapping queries on one client; ordering is deterministic.

