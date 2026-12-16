/**
 * One-time database bootstrap. Requires a PostgreSQL superuser connection
 * (DATABASE_ADMIN_URL). Creates:
 *   - lexvyra_owner : owns the schema, runs migrations.
 *   - lexvyra_app   : runtime role. NOT owner, NOBYPASSRLS => RLS applies.
 *   - lexvyra_worker: background jobs (reminders). NOBYPASSRLS; narrow role-specific
 *                     RLS policies and column grants. NOLOGIN unless a password is set.
 * Idempotent: safe to re-run.
 */
import { Client } from "pg";

const adminUrl = required("DATABASE_ADMIN_URL");
const dbName = process.env.LEXVYRA_DB_NAME ?? "lexvyra";
const ownerPassword = required("LEXVYRA_OWNER_PASSWORD");
const appPassword = required("LEXVYRA_APP_PASSWORD");
const workerPassword = process.env.LEXVYRA_WORKER_PASSWORD || null;

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is required`);
  return v;
}
const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`Unsafe identifier: ${s}`);
  return s;
};

async function main() {
  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  for (const [role, pw] of [
    ["lexvyra_owner", ownerPassword],
    ["lexvyra_app", appPassword],
  ] as const) {
    const exists = await admin.query("select 1 from pg_roles where rolname = $1", [role]);
    const q = admin.escapeLiteral(pw);
    if (exists.rowCount === 0) {
      await admin.query(`create role ${role} login password ${q} nosuperuser nocreatedb nocreaterole nobypassrls`);
    } else {
      await admin.query(`alter role ${role} with login password ${q} nosuperuser nobypassrls`);
    }
  }
  {
    const exists = await admin.query("select 1 from pg_roles where rolname = 'lexvyra_worker'");
    const login = workerPassword ? `login password ${admin.escapeLiteral(workerPassword)}` : "nologin";
    await admin.query(`${exists.rowCount === 0 ? "create" : "alter"} role lexvyra_worker with ${login} nosuperuser nocreatedb nocreaterole nobypassrls`);
  }
  const db = await admin.query("select 1 from pg_database where datname = $1", [dbName]);
  if (db.rowCount === 0) await admin.query(`create database ${ident(dbName)} owner lexvyra_owner`);
  await admin.end();

  const inDb = new Client({ connectionString: adminUrl.replace(/\/[^/?]*(\?|$)/, `/${dbName}$1`) });
  await inDb.connect();
  await inDb.query("alter schema public owner to lexvyra_owner");
  await inDb.query("revoke all on schema public from public");
  await inDb.query("grant usage on schema public to lexvyra_app, lexvyra_worker");
  await inDb.query("create extension if not exists pgcrypto");
  await inDb.end();
  console.log(`Bootstrap complete for database "${dbName}".`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
