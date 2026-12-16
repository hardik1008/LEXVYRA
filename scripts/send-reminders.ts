/**
 * Obligation reminder job. Run on a schedule (e.g. hourly via cron):
 *   pnpm jobs:reminders
 * Connects as lexvyra_worker (DATABASE_WORKER_URL), which sees only open,
 * owned obligations through role-specific RLS policies. Sends nothing and
 * exits cleanly when email delivery is not configured.
 */
import { Pool } from "pg";
import { capabilities, env } from "@/server/env";
import { sendEmail } from "@/server/email";
import { localDate, reminderText, shouldRemind } from "@/server/jobs/reminder-schedule";

async function main() {
  if (!capabilities.emailDelivery) {
    console.log("Email delivery is not configured; no reminders sent.");
    return;
  }
  const url = process.env.DATABASE_WORKER_URL;
  if (!url) throw new Error("DATABASE_WORKER_URL is required");
  const pool = new Pool({ connectionString: url, max: 2 });
  const { rows } = await pool.query<{
    id: string; org_id: string; title: string; due_date: string; reminder_days_before: number; last_reminded_on: string | null;
    org_name: string; tz: string; email: string; name: string;
  }>(`select o.id, o.org_id, o.title, to_char(o.due_date, 'YYYY-MM-DD') as due_date, o.reminder_days_before,
            to_char(o.last_reminded_on, 'YYYY-MM-DD') as last_reminded_on, g.name as org_name, g.default_timezone as tz, u.email, u.name
       from obligations o
       join organizations g on g.id = o.org_id
       join memberships m on m.org_id = o.org_id and m.user_id = o.owner_user_id and m.status = 'ACTIVE'
       join "user" u on u.id = o.owner_user_id
      where o.status = 'OPEN' and o.due_date <= current_date + o.reminder_days_before + 1`);
  let sent = 0, failed = 0;
  const now = new Date();
  for (const r of rows) {
    const today = localDate(now, r.tz);
    if (!shouldRemind(today, r.due_date, r.reminder_days_before, r.last_reminded_on)) continue;
    const res = await sendEmail({
      to: r.email,
      subject: `Reminder: ${r.title}`,
      text: `Hello ${r.name},\n\nAn obligation you own in ${r.org_name} is ${reminderText(r.title, today, r.due_date)}:\n\n${r.title}\n\nMark it complete in LEXVYRA once it is done, with a note on how it was satisfied.`,
      action: { label: "Open obligations", url: `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/obligations` },
    });
    if (!res.delivered) { failed++; continue; }
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("update obligations set last_reminded_on = $1 where id = $2", [today, r.id]);
      await client.query(
        "insert into audit_events (org_id, actor_user_id, action, resource_type, resource_id, result) values ($1, null, 'obligation.reminder_sent', 'obligation', $2, 'SUCCESS')",
        [r.org_id, r.id],
      );
      await client.query("commit");
      sent++;
    } catch (e) {
      await client.query("rollback");
      throw e;
    } finally {
      client.release();
    }
  }
  await pool.end();
  console.log(`Reminders sent: ${sent}. Failed: ${failed}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
