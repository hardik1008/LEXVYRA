# Test strategy

| Layer | Tool | Location | What it proves |
| --- | --- | --- | --- |
| Unit | Vitest | `tests/unit` | Role matrix and ABAC rules (restricted never implied by role, expiry, external counsel), policy engine (fail-closed facts, strict schemas, routing excludes requester, outcomes), VYRA core (ranking, data escaping, citation validation), upload validation, safe redirects |
| Integration | Vitest + PostgreSQL | `tests/integration` | RLS isolation without filters, cross-tenant writes rejected, no rows without scope, OWNER denied restricted matters, VYRA retrieval honours classification, audit append-only, activated versions immutable, self-approval and non-approver decisions refused, VYRA blocked without provider, injected test provider (no network) with citation validation, per-user AI history, scope not leaking across pooled connections, extraction immutability and restricted-passage search, contract reviews with a fake provider (blocked, findings, malformed output fails closed, sign-off needs every decision), delegation and on-behalf decisions, invoice review separation, RLS forced on every table with `org_id` |
| End-to-end | Playwright | `tests/e2e` | Two users in separate browsers: sign-up, organisation, invitation link, policy builder, fail-closed routing, request, invitation acceptance, decision by a different person, knowledge verification by a second person, VYRA without a provider, obligations, upload and byte-exact download, restricted document returns 404 to another user, all main pages load; document text extraction and passage evidence, global search, governance records, counsel spend with four-eyes review, approval delegation, TOTP enrolment and challenge |

## Rules

- No paid model calls in tests: inject an `AIProvider` implementation.
- Integration and e2e tests write real records to the configured database. Point `DATABASE_URL` at a dedicated test database in CI.
- Auth rate limits apply during e2e; the journey stays within them.

## Running

```bash
pnpm test:unit
```

```bash
pnpm test:integration
```

```bash
pnpm test:e2e
```
