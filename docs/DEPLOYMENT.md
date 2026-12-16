# Deployment

LEXVYRA has **not** been deployed publicly. Deployment, hosting spend and any paid services require the owner's approval.

## Requirements

- Node.js 22+, pnpm 10
- PostgreSQL 16 with a superuser (or equivalent) for the one-time bootstrap of roles
- Persistent disk for `STORAGE_LOCAL_ROOT` (local storage adapter), included in backups
- HTTPS termination in front of the app

## Steps

1. Provision PostgreSQL and set `DATABASE_ADMIN_URL`, `LEXVYRA_OWNER_PASSWORD`, `LEXVYRA_APP_PASSWORD`, `DATABASE_MIGRATION_URL`, `DATABASE_URL`.
2. Set `BETTER_AUTH_SECRET` (48+ random bytes) and `BETTER_AUTH_URL` to the public HTTPS origin.
3. Optional: Google OAuth credentials; `AI_PROVIDER=anthropic`, `AI_MODEL`, `ANTHROPIC_API_KEY`; email with `EMAIL_PROVIDER=smtp`, `SMTP_URL`, `EMAIL_FROM` (enables verification, password reset, invitations, reminders and escalations); `LEXVYRA_WORKER_PASSWORD` and `DATABASE_WORKER_URL` for scheduled jobs.
4. Bootstrap, migrate and load reference data:

```bash
pnpm db:setup
```

5. Build and start:

```bash
pnpm build
```

```bash
pnpm start
```

`NODE_ENV=production` enables secure cookies and HSTS.

## Scheduled jobs

Run these from cron (or your scheduler) with the production environment. Both connect as `lexvyra_worker`, are idempotent and safe to rerun.

```bash
pnpm jobs:reminders
```

```bash
pnpm jobs:escalations
```

Suggested cadence: reminders daily, escalations hourly.

## Operations checklist

- Database backups with point-in-time recovery; back up the storage directory together with the database (versions reference storage keys and hashes).
- Never run the app as `lexvyra_owner`; it must use `lexvyra_app` so RLS applies.
- Run migrations with `pnpm db:migrate` before starting a new release.
- Logs are structured JSON on stdout with secrets redacted; ship them to your log platform.
- The local storage adapter assumes a single application instance. Multi-instance deployments need a shared object-storage adapter (not yet implemented).
