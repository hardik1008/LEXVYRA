CREATE TABLE "approval_delegations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"delegator_user_id" text NOT NULL,
	"delegate_user_id" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "approval_decisions" ADD COLUMN "on_behalf_of_user_id" text;--> statement-breakpoint
ALTER TABLE "approval_requests" ADD COLUMN "due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "approval_requests" ADD COLUMN "escalated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "approval_delegations" ADD CONSTRAINT "approval_delegations_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval_delegations" ADD CONSTRAINT "approval_delegations_delegator_user_id_user_id_fk" FOREIGN KEY ("delegator_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval_delegations" ADD CONSTRAINT "approval_delegations_delegate_user_id_user_id_fk" FOREIGN KEY ("delegate_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "delegations_delegate_idx" ON "approval_delegations" USING btree ("org_id","delegate_user_id");--> statement-breakpoint
ALTER TABLE "approval_decisions" ADD CONSTRAINT "approval_decisions_on_behalf_of_user_id_user_id_fk" FOREIGN KEY ("on_behalf_of_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "approval_decision_authority_uq" ON "approval_decisions" USING btree ("request_id",coalesce("on_behalf_of_user_id", "approver_user_id"));--> statement-breakpoint
SELECT lexvyra_secure_tenant_table('approval_delegations');
--> statement-breakpoint
-- Delegations are revoked, never rewritten: only revoked_at may change.
REVOKE UPDATE ON "approval_delegations" FROM lexvyra_app;
--> statement-breakpoint
GRANT UPDATE ("revoked_at") ON "approval_delegations" TO lexvyra_app;
--> statement-breakpoint
ALTER TABLE "approval_delegations" ADD CONSTRAINT delegation_not_self CHECK (delegator_user_id <> delegate_user_id);
--> statement-breakpoint
ALTER TABLE "approval_delegations" ADD CONSTRAINT delegation_window CHECK (ends_at > starts_at AND ends_at <= starts_at + interval '90 days');
--> statement-breakpoint
ALTER TABLE "approval_decisions" ADD CONSTRAINT decision_on_behalf_not_self CHECK (on_behalf_of_user_id IS NULL OR on_behalf_of_user_id <> approver_user_id);
--> statement-breakpoint
-- Escalation worker: reads overdue pending requests, marks them escalated, writes one audit row.
GRANT SELECT ("id", "org_id", "title", "status", "requested_by", "requirements", "due_at", "escalated_at") ON "approval_requests" TO lexvyra_worker;
--> statement-breakpoint
GRANT UPDATE ("escalated_at") ON "approval_requests" TO lexvyra_worker;
--> statement-breakpoint
GRANT SELECT ("request_id", "approver_user_id", "on_behalf_of_user_id") ON "approval_decisions" TO lexvyra_worker;
--> statement-breakpoint
GRANT SELECT ("role") ON "memberships" TO lexvyra_worker;
--> statement-breakpoint
CREATE POLICY worker_overdue_requests ON "approval_requests" FOR SELECT TO lexvyra_worker
  USING (status = 'PENDING' AND due_at IS NOT NULL AND due_at < now());
--> statement-breakpoint
CREATE POLICY worker_mark_escalated ON "approval_requests" FOR UPDATE TO lexvyra_worker
  USING (status = 'PENDING' AND due_at < now()) WITH CHECK (status = 'PENDING');
--> statement-breakpoint
CREATE POLICY worker_request_decisions ON "approval_decisions" FOR SELECT TO lexvyra_worker USING (true);
--> statement-breakpoint
CREATE POLICY worker_audit_escalation ON "audit_events" FOR INSERT TO lexvyra_worker
  WITH CHECK (action = 'approval.escalated' AND resource_type = 'approval_request' AND actor_user_id IS NULL);
