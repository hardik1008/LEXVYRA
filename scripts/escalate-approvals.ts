/**
 * Approval escalation job. Run on a schedule (e.g. every 15 minutes):
 *   pnpm jobs:escalations
 * Connects as lexvyra_worker, which sees only PENDING requests past their
 * deadline. For each one not yet escalated it emails the approvers still
 * needed and, if the policy names one, members of the escalation role. It is
 * a notice only: it never changes who may approve. Exits cleanly when email
 * delivery is not configured.
 */
import { Pool } from "pg";
import { capabilities, env } from "@/server/env";
import { sendEmail } from "@/server/email";
import { outcome, pendingApprovers, policyDefinitionSchema, ruleForApprover, type Decision, type Member } from "@/server/domain/policy-engine";

async function main() {
  if (!capabilities.emailDelivery) {
    console.log("Email delivery is not configured; no escalations sent.");
    return;
  }
  const url = process.env.DATABASE_WORKER_URL;
  if (!url) throw new Error("DATABASE_WORKER_URL is required");
  const pool = new Pool({ connectionString: url, max: 2 });
  const base = env.BETTER_AUTH_URL.replace(/\/$/, "");
  const { rows: requests } = await pool.query<{ id: string; org_id: string; title: string; requested_by: string; requirements: unknown; org_name: string }>(
    `select r.id, r.org_id, r.title, r.requested_by, r.requirements, g.name as org_name
       from approval_requests r join organizations g on g.id = r.org_id
      where r.status = 'PENDING' and r.due_at < now() and r.escalated_at is null`);
  let escalated = 0, failed = 0;
  for (const r of requests) {
    const def = policyDefinitionSchema.safeParse(r.requirements);
    if (!def.success) { failed++; continue; }
    const { rows: members } = await pool.query<{ user_id: string; role: Member["role"]; email: string; name: string }>(
      `select m.user_id, m.role, u.email, u.name from memberships m join "user" u on u.id = m.user_id where m.org_id = $1 and m.status = 'ACTIVE'`, [r.org_id]);
    const { rows: ds } = await pool.query<{ approver_user_id: string; on_behalf_of_user_id: string | null; approver_role: Member["role"]; decision: "APPROVE" | "REJECT" }>(
      `select approver_user_id, on_behalf_of_user_id, approver_role, decision from approval_decisions where request_id = $1 order by created_at`, [r.id]);
    const decisions: Decision[] = [];
    for (const d of ds) {
      const uid = d.on_behalf_of_user_id ?? d.approver_user_id;
      decisions.push({ approverUserId: uid, decision: d.decision, satisfiesRule: ruleForApprover(def.data, { userId: uid, role: d.approver_role }, decisions) });
    }
    if (outcome(def.data, decisions) !== "PENDING") continue;
    const decided = new Set(ds.flatMap((d) => [d.approver_user_id, d.on_behalf_of_user_id ?? d.approver_user_id]));
    const needed = pendingApprovers(def.data, members.map((m) => ({ userId: m.user_id, role: m.role })), r.requested_by, decisions, decided);
    const recipients = new Map<string, { email: string; name: string; why: string }>();
    for (const n of needed) {
      const m = members.find((x) => x.user_id === n.userId)!;
      recipients.set(m.user_id, { email: m.email, name: m.name, why: "Your decision is still needed." });
    }
    if (def.data.escalateToRole) {
      for (const m of members.filter((x) => x.role === def.data.escalateToRole && !recipients.has(x.user_id))) {
        recipients.set(m.user_id, { email: m.email, name: m.name, why: "You are notified because this policy escalates overdue requests to your role. This does not make you an approver." });
      }
    }
    let delivered = 0;
    for (const p of recipients.values()) {
      const res = await sendEmail({
        to: p.email,
        subject: `Overdue approval: ${r.title}`,
        text: `Hello ${p.name},\n\nAn approval request in ${r.org_name} has passed its decision deadline:\n\n${r.title}\n\n${p.why}`,
        action: { label: "Open request", url: `${base}/approvals/${r.id}` },
      });
      if (res.delivered) delivered++;
    }
    if (recipients.size > 0 && delivered === 0) { failed++; continue; }
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("update approval_requests set escalated_at = now() where id = $1", [r.id]);
      await client.query(
        "insert into audit_events (org_id, actor_user_id, action, resource_type, resource_id, result, metadata) values ($1, null, 'approval.escalated', 'approval_request', $2, 'SUCCESS', $3)",
        [r.org_id, r.id, JSON.stringify({ notified: delivered, intended: recipients.size })],
      );
      await client.query("commit");
      escalated++;
    } catch (e) {
      await client.query("rollback");
      throw e;
    } finally {
      client.release();
    }
  }
  await pool.end();
  console.log(`Escalated: ${escalated}. Failed: ${failed}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
