ALTER TABLE "obligations" ADD COLUMN "last_reminded_on" date;--> statement-breakpoint
-- Reminder worker: RLS stays on. The worker role (created by db:bootstrap, NOBYPASSRLS)
-- gets role-specific policies and column-level grants covering only what reminders need.
GRANT SELECT ("id", "org_id", "title", "due_date", "reminder_days_before", "status", "owner_user_id", "last_reminded_on") ON "obligations" TO lexvyra_worker;
--> statement-breakpoint
GRANT UPDATE ("last_reminded_on") ON "obligations" TO lexvyra_worker;
--> statement-breakpoint
GRANT SELECT ("id", "name", "default_timezone") ON "organizations" TO lexvyra_worker;
--> statement-breakpoint
GRANT SELECT ("org_id", "user_id", "status") ON "memberships" TO lexvyra_worker;
--> statement-breakpoint
GRANT SELECT ("id", "name", "email") ON "user" TO lexvyra_worker;
--> statement-breakpoint
GRANT INSERT ON "audit_events" TO lexvyra_worker;
--> statement-breakpoint
CREATE POLICY worker_open_obligations ON "obligations" FOR SELECT TO lexvyra_worker
  USING (status = 'OPEN' AND owner_user_id IS NOT NULL);
--> statement-breakpoint
CREATE POLICY worker_mark_reminded ON "obligations" FOR UPDATE TO lexvyra_worker
  USING (status = 'OPEN' AND owner_user_id IS NOT NULL) WITH CHECK (status = 'OPEN');
--> statement-breakpoint
CREATE POLICY worker_org_names ON "organizations" FOR SELECT TO lexvyra_worker USING (true);
--> statement-breakpoint
CREATE POLICY worker_active_members ON "memberships" FOR SELECT TO lexvyra_worker USING (status = 'ACTIVE');
--> statement-breakpoint
CREATE POLICY worker_audit_reminder ON "audit_events" FOR INSERT TO lexvyra_worker
  WITH CHECK (action = 'obligation.reminder_sent' AND resource_type = 'obligation' AND actor_user_id IS NULL);
