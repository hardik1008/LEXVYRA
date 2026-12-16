# Security model

## Identity

- better-auth with email/password (12–128 characters) and Google OAuth only when credentials are configured.
- Sessions are stored in PostgreSQL, last 7 days, and are re-validated on every request (no cookie cache), so revocation takes effect immediately. Secure cookies in production.
- Rate limits stored in the database: sign-in 8/min, sign-up 5/min, other auth routes 100/min per client.

## Tenancy (defence in depth)

1. **Application scope.** Every query runs inside `withScope`, which sets `app.user_id` / `app.org_id` with `set_config(..., true)` (transaction-local, pool-safe). The organisation is taken from a validated active membership, never from client input.
2. **Database RLS.** Every tenant table has `ENABLE` + `FORCE ROW LEVEL SECURITY` with `org_id = app_org_id()` policies. The runtime role `lexvyra_app` is `NOSUPERUSER NOBYPASSRLS` and does not own any table. Without a scope it sees nothing.
3. **Domain checks.** Each domain function re-derives permissions from the actor and the row.

## Authorisation

RBAC (role → permission) plus ABAC (classification, matter participation, document grants, expiry). See [AUTHORIZATION_MATRIX.md](AUTHORIZATION_MATRIX.md). Not-found and forbidden are indistinguishable to the caller, and denials are audited.

## Confidentiality

| Classification | Who can read |
| --- | --- |
| PUBLIC, INTERNAL | Any member with the read permission (not external counsel) |
| CONFIDENTIAL | Legal admins and lawyers, plus participants/grantees/creator |
| RESTRICTED | Only participants, grantees and the creator. **OWNER and ADMIN have no implicit access.** |

New matters and uploads default to RESTRICTED. Linking a document to a matter never broadens access to the document.

## Integrity

- Audit log is append-only: a trigger rejects UPDATE/DELETE; the app role only has SELECT/INSERT.
- Activated playbook and policy versions are immutable (triggers); only `ACTIVE → SUPERSEDED` is allowed.
- Document version identity and verified hashes are immutable; legal holds block archiving.
- Approval requirements are snapshotted at submission.
- Extracted passages are immutable; contract-review findings only allow their decision columns to change.
- Invoice reviewers and delegates are checked in the database as well as the app (reviewer ≠ recorder, no self-delegation).

## AI safety

- No provider → no calls. Keys only via environment.
- Retrieval is filtered by the requesting user's permissions in SQL before ranking.
- Record text is escaped and wrapped as data; the system prompt forbids following embedded instructions and stating law.
- Citations are validated against supplied references; answers await human review.
- Execution records keep context IDs, not content.

## Transport and headers

`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, strict referrer policy, permissions policy, COOP, HSTS in production, `Cache-Control: private, no-store` on application routes. Downloads are `attachment` with a sandboxing CSP.

## Secrets

Never committed (`.env*` ignored except `.env.example`). Invitation tokens are 32 random bytes, stored only as SHA-256 hashes and shown once. TOTP secrets and backup codes are stored encrypted by better-auth; two-factor verification is rate limited.
