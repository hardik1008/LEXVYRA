# LEXVYRA

An AI-native legal operating system for in-house legal teams. LEXVYRA keeps an organisation's matters, documents, approvals, obligations, entities, playbooks and institutional knowledge in one permission-aware system. **VYRA**, its intelligence layer, answers questions only from records the asking user is allowed to see, cites every record it relies on, and holds every answer for human review.

> LEXVYRA does not provide legal advice. No jurisdiction has validated legal coverage in this release; see [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md).

## What works today

| Area | Capability |
| --- | --- |
| Accounts & tenancy | Email/password sign-up and sign-in (Google when configured), TOTP two-factor, verification and password reset when email is configured, organisations, invitations by one-time link, eight roles, organisation switching, database row-level security on every tenant table |
| Company | Company profile (optimistic concurrency), corporate entities with a cycle-safe ownership graph, ISO 3166-1 jurisdiction registry |
| Matters | Intake, lifecycle, participants (with expiring external-counsel access), tasks, notes, activity trail; **restricted by default** |
| Vault | Validated uploads (allowlist + content signature), staged writes with SHA-256 read-back verification, immutable versions, re-verified downloads, access grants, matter links, archive/restore, legal hold, crash recovery |
| Evidence | Text extraction from PDF, DOCX and text into numbered, immutable passages with page and clause references; full-text search |
| Contract review | Playbook-based review with cited passages, validated model output, per-finding human decisions and sign-off |
| Governance | Versioned playbooks (preferred / fallback / walk-away), declarative approval policies with immutable activated versions, officers and board/shareholder records |
| Approvals | Fact-based routing that fails closed, segregation of duties (no self-approval), frozen requirements, permanent decision records, SLA deadlines, escalation notices, time-boxed delegation |
| Knowledge | Facts and preferences with provenance, contradiction detection, human conflict resolution, four-eyes verification, superseded history |
| Obligations | Deadlines with owners, reminder windows, emailed reminders, completion / waiver evidence |
| Counsel spend | Law firms, invoices with four-eyes review, matter budgets |
| Search | One permission-aware search across matters, documents, passages, knowledge, entities and obligations |
| VYRA | Permission-filtered retrieval, prompt-injection isolation, citation validation, execution records, human review; runs on Anthropic when configured and degrades honestly when not |
| Reports | Defined operational metrics and an append-only, filterable audit log |

## Quick start

Requirements: Node 22+, pnpm 10, PostgreSQL 16 (or Docker).

```bash
pnpm install
```

```bash
docker compose up -d postgres
```

```bash
cp .env.example .env.local
```

Fill in `.env.local`: set `BETTER_AUTH_SECRET` (`openssl rand -base64 48`), choose role passwords, and update the three database URLs to match.

```bash
pnpm db:setup
```

```bash
pnpm dev
```

Open http://localhost:3000, create an account, then an organisation. The onboarding checklist guides the rest. Nothing is pre-populated: every record you see is one you or your colleagues created.

### Enabling VYRA answers

VYRA is off by default and makes no model calls. To enable it, set in `.env.local`:

```
AI_PROVIDER=anthropic
AI_MODEL=claude-opus-5-5
ANTHROPIC_API_KEY=...
```

Without a provider, VYRA still records the question and shows which of your records match it.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` / `pnpm build` / `pnpm start` | Run, build, serve |
| `pnpm lint` / `pnpm typecheck` | Static checks |
| `pnpm test:unit` | Pure policy, engine, AI-core and validation tests (no database) |
| `pnpm test:integration` | Security tests against PostgreSQL as the RLS-bound app role |
| `pnpm test:e2e` | Two-person browser journey (starts `pnpm dev` if nothing is running) |
| `pnpm db:setup` | Create roles and database, migrate, load reference data |
| `pnpm db:generate` / `pnpm db:migrate` | Schema migrations |
| `pnpm jobs:reminders` / `pnpm jobs:escalations` | Scheduled obligation reminders and approval escalations |
| `pnpm docs:authz` | Regenerate the authorisation matrix from `policy.ts` |

## Documentation

Architecture, security model, threat model, authorisation matrix, schema, roadmap, build progress, test strategy, deployment and provider strategy live in [`docs/`](docs). Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/BUILD_PROGRESS.md](docs/BUILD_PROGRESS.md).
