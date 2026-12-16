# Build progress

Status as of 2026-12-15. Classifications: **COMPLETE** (all listed items work and are tested where it matters), **PARTIAL** (usable subset; gaps listed), **BLOCKED** (needs an external decision or service), **NOT STARTED**.

| # | Increment | Status | Delivered | Gaps |
| --- | --- | --- | --- | --- |
| 01 | Product foundation & design system | COMPLETE | Next.js 16, TypeScript strict, Tailwind tokens, component library, responsive shell, lint/typecheck/test tooling, docs, env config | — |
| 02 | Auth, organisations, multi-tenancy | COMPLETE | Email/password, Google when configured, organisations, invitations (emailed when SMTP is configured), memberships, roles, org switching, RLS, default-deny tests; email verification and password reset when SMTP is configured; TOTP two-factor with encrypted backup codes | Email features stay off until an SMTP provider is chosen |
| 03 | Company intelligence & governance | PARTIAL | Profile, entities + ownership graph, jurisdiction registry, versioned playbooks, declarative approval policies, memory with provenance & conflicts, permission-aware context, onboarding checklist | Jurisdiction pack authoring/validation lifecycle has schema only; no packs (requires qualified legal review) |
| 04 | Matters & confidentiality | COMPLETE | Intake, lifecycle, participants with expiry, tasks, notes, activity, classifications, external counsel, matter-level permissions, audit | — |
| 05 | Secure document vault | PARTIAL | Storage interface + local adapter, validation, staged upload, SHA-256, immutable versions, grants, matter links, archive/restore, legal hold, capability reporting, upload recovery | Cloud object storage adapter; hard deletion workflow (archive only); malware scanning |
| 06 | Document parsing & evidence | PARTIAL | Text extraction for PDF (text layer), DOCX and plain text on upload and on demand; hash-verified source; clause-aware segmentation into immutable, numbered passages with page and clause references; full-text search over permitted documents; extraction history and reprocessing | No OCR (scanned PDFs are reported as unsupported); no table/layout extraction |
| 07 | VYRA runtime & harness | PARTIAL | Provider-neutral interface, Anthropic adapter (with server-side refusal fallback), permission-aware context, prompt versioning, execution states, human review, token/latency tracking, AI audit metadata, injection defences, request timeouts | Tool registry, cost budgets per organisation |
| 08 | Contract review & risk | PARTIAL | Playbook-based review of an extracted document: each position assessed (meets preferred / within fallback / outside fallback / beyond walk-away / not found / unclear) with cited passages; model output schema-validated and passage citations checked, unsupported claims downgraded; per-finding human accept/reject; sign-off only when every finding is decided; reviews blocked honestly without a provider | Runs in-process after the response (no durable job queue); no redline generation |
| 09 | Legal research & citations | NOT STARTED | — | Needs approved source connectors and validated packs |
| 10 | Company knowledge RAG | PARTIAL | Memory, entity and document-passage retrieval filtered by permissions before ranking; passages cited to page/clause and re-checked on display; conflict awareness | Lexical retrieval only (no embeddings); retention controls |
| 11 | Document editor & redlining | NOT STARTED | — | — |
| 12 | Workflow & approvals | PARTIAL | Declarative conditions, multi-rule chains, decision records, SLA deadlines, scheduled escalation notices to a named role, time-boxed delegation with on-behalf decisions (one decision per authority, never for the requester) | Generic workflow definitions; escalation notifies, it does not reassign |
| 13 | Obligations & renewals | PARTIAL | Records, owners, reminder windows, completion/waiver evidence, due-soon and overdue views, scheduled email reminders (idempotent, worker role) | Extraction from documents, calendar export |
| 14 | Corporate governance | PARTIAL | Entities and relationships, officers/directors with appointment and cessation, governance records (board and shareholder resolutions, filings) optionally linked to vault documents | Shareholding registers, statutory filing calendars |
| 15 | Compliance & regulatory | NOT STARTED | — | Needs validated jurisdiction content |
| 16 | External counsel & spend | PARTIAL | Time-boxed access for external counsel; law firm records, invoices with four-eyes review (received → approved/disputed → paid), matter budgets, per-currency totals | No currency conversion, e-billing (LEDES) import or panel management |
| 17 | Collaboration & workspaces | PARTIAL | Matter notes, tasks, activity, email notices for invitations, reminders and escalations | Mentions, in-app notification centre |
| 18 | Enterprise integrations | NOT STARTED | — | Needs owner decisions on providers |
| 19 | Search, analytics & reporting | PARTIAL | Global permission-aware search (matters, documents, passages, knowledge, entities, obligations), defined metrics, filterable audit log | Exports, custom reports |
| 20 | Internationalisation | PARTIAL | Per-organisation time zone, locale and currency used for formatting | UI translations |
| 21 | Jurisdiction packs | BLOCKED | — | Requires qualified legal reviewers |
| 22 | Enterprise security & admin | PARTIAL | RLS, append-only audit, role administration, rate limits, security headers, TOTP MFA, separate least-privilege worker role for jobs | SSO/SAML, SCIM, MFA enforcement policy, data export/retention tooling, strict CSP |
| 23 | Entitlements, reliability, performance | BLOCKED | — | Billing must not be enabled without owner approval |
| 24 | Production readiness | PARTIAL | Production build passes; deployment guide including scheduled jobs | Hosting, backups, monitoring are deployment decisions not yet made |

## Verification run (2026-12-15)

- `pnpm lint`, `pnpm typecheck`: clean
- `pnpm test:unit`: 51 passed
- `pnpm test:integration`: 37 passed (PostgreSQL 16, runtime role)
- `pnpm test:e2e`: 2 passed (two-person journey; evidence, search, governance, spend, delegation and MFA flow)
- `pnpm build`: succeeded
