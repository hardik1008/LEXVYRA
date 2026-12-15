# Build progress

Status as of 2026-12-14. Classifications: **COMPLETE** (all listed items work and are tested where it matters), **PARTIAL** (usable subset; gaps listed), **BLOCKED** (needs an external decision or service), **NOT STARTED**.

| # | Increment | Status | Delivered | Gaps |
| --- | --- | --- | --- | --- |
| 01 | Product foundation & design system | COMPLETE | Next.js 16, TypeScript strict, Tailwind tokens, component library, responsive shell, lint/typecheck/test tooling, docs, env config | — |
| 02 | Auth, organisations, multi-tenancy | PARTIAL | Email/password, Google when configured, organisations, invitations, memberships, roles, org switching, RLS, default-deny tests | Email verification and password reset need an email provider (BLOCKED on that choice); no MFA |
| 03 | Company intelligence & governance | PARTIAL | Profile, entities + ownership graph, jurisdiction registry, versioned playbooks, declarative approval policies, memory with provenance & conflicts, permission-aware context, onboarding checklist | Jurisdiction pack authoring/validation lifecycle has schema only; no packs (requires qualified legal review) |
| 04 | Matters & confidentiality | COMPLETE | Intake, lifecycle, participants with expiry, tasks, notes, activity, classifications, external counsel, matter-level permissions, audit | — |
| 05 | Secure document vault | PARTIAL | Storage interface + local adapter, validation, staged upload, SHA-256, immutable versions, grants, matter links, archive/restore, legal hold, capability reporting, upload recovery | Cloud object storage adapter; hard deletion workflow (archive only); malware scanning |
| 06 | Document parsing & evidence | NOT STARTED | — | — |
| 07 | VYRA runtime & harness | PARTIAL | Provider-neutral interface, Anthropic adapter (with server-side refusal fallback), permission-aware context, prompt versioning, execution states, human review, token/latency tracking, AI audit metadata, injection defences | Tool registry, structured outputs, cost budgets per organisation |
| 08 | Contract review & risk | NOT STARTED | — | Depends on 06 |
| 09 | Legal research & citations | NOT STARTED | — | Needs approved source connectors and validated packs |
| 10 | Company knowledge RAG | PARTIAL | Structured memory retrieval with permission filters before ranking, source-linked answers, conflict awareness | Document evidence retrieval (needs 06), embeddings, retention controls |
| 11 | Document editor & redlining | NOT STARTED | — | — |
| 12 | Workflow & approvals | PARTIAL | Declarative conditions, multi-rule approval chains, decision records, typed request states | Delegation, escalation, SLA tracking, generic workflow definitions |
| 13 | Obligations & renewals | PARTIAL | Records, owners, reminder windows, completion/waiver evidence, due-soon and overdue views | Extraction from documents, email reminders, escalation, calendar export |
| 14 | Corporate governance | PARTIAL | Entity records and relationships | Board/shareholder records, governance documents |
| 15 | Compliance & regulatory | NOT STARTED | — | — |
| 16 | External counsel & spend | PARTIAL | Time-boxed matter/document access for external counsel | Spend, invoices, panels |
| 17 | Collaboration & workspaces | PARTIAL | Matter notes, tasks, activity | Comments, mentions, notifications |
| 18 | Enterprise integrations | NOT STARTED | — | — |
| 19 | Search, analytics & reporting | PARTIAL | Defined metrics, filterable audit log, matter/vault filters | Global search, exports |
| 20 | Internationalisation | PARTIAL | Per-organisation time zone, locale and currency used for formatting | UI translations |
| 21 | Jurisdiction packs | NOT STARTED | — | Requires qualified reviewers |
| 22 | Enterprise security & admin | PARTIAL | RLS, append-only audit, role administration, rate limits, security headers | SSO/SAML, MFA, SCIM, data export/retention tooling, strict CSP |
| 23 | Entitlements, reliability, performance | NOT STARTED | — | Billing must not be enabled without owner approval |
| 24 | Production readiness | PARTIAL | Production build passes; deployment guide | Hosting, backups, monitoring are deployment decisions not yet made |

## Verification run (2026-12-14)

- `pnpm lint`, `pnpm typecheck`: clean
- `pnpm test:unit`: 29 passed
- `pnpm test:integration`: 14 passed (PostgreSQL 16, runtime role)
- `pnpm test:e2e`: 1 two-person journey passed
- `pnpm build`: succeeded (34 routes)
