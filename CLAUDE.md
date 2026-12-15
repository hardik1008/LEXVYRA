# LEXVYRA — instructions for Claude Code sessions

@AGENTS.md

## Ground rules (from the master build specification)

- No fake, sample or seeded tenant data, and no fabricated statuses or metrics. Reference data (jurisdictions) is the only seed.
- Fail closed. Missing facts, unknown policy fields, unconfigured providers and permission doubts all deny.
- Tenant isolation is enforced twice: application scope (`withScope`) and PostgreSQL RLS. The runtime role `lexvyra_app` must never be the table owner or have BYPASSRLS.
- OWNER and ADMIN do **not** automatically see RESTRICTED (or CONFIDENTIAL) content. Keep `policy.ts` and `access-sql.ts` in lock-step.
- Consequential actions need a human decision. Never execute code from the database; approval policies are declarative and zod-validated.
- Never commit secrets. Never enable paid services or deploy publicly without the owner's approval. No paid model calls in tests (inject a test `AIProvider`).
- Keep `docs/` truthful: do not document planned features as implemented. Update `docs/BUILD_PROGRESS.md` with COMPLETE / PARTIAL / BLOCKED / NOT STARTED.

## Where things are

- `src/server/domain/*` — business logic; every function takes `(tx, actor, input)` and re-checks permissions.
- `src/server/permissions/policy.ts` — RBAC/ABAC (pure). `access-sql.ts` — the same rules as SQL predicates for lists.
- `src/server/actions.ts`, `action-helpers.ts`, `page.ts` — the only patterns for mutations and page loads.
- `drizzle/` — migrations. `0001_security.sql` and later custom migrations hold RLS, triggers and grants; add new tenant tables to RLS.
- `src/server/ai/` — provider-neutral AI. Vendor SDKs only inside adapters.

## Conventions and gotchas

- In Drizzle, a column interpolated inside a `sql` template **in a select list** renders unqualified. Write correlated subqueries with explicit `table.column` names (see `listPolicies`).
- React 19 resets uncontrolled form fields after an action; forms submit through `keepValuesOnSubmit` so errors don't wipe input.
- `cacheComponents` is off (ADR-006): every page is per-request and tenant-specific.
- Run `pnpm lint && pnpm typecheck && pnpm test:unit && pnpm test:integration && pnpm build` before declaring work done.
