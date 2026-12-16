CREATE TYPE "public"."finding_assessment" AS ENUM('MEETS_PREFERRED', 'WITHIN_FALLBACK', 'OUTSIDE_FALLBACK', 'BEYOND_WALK_AWAY', 'NOT_FOUND', 'UNCLEAR');--> statement-breakpoint
CREATE TYPE "public"."finding_decision" AS ENUM('PENDING', 'ACCEPTED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."contract_review_status" AS ENUM('BLOCKED', 'RUNNING', 'AWAITING_REVIEW', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TABLE "contract_review_findings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"review_id" uuid NOT NULL,
	"position_id" uuid NOT NULL,
	"clause_type" text NOT NULL,
	"assessment" "finding_assessment" NOT NULL,
	"explanation" text NOT NULL,
	"evidence" jsonb NOT NULL,
	"suggested_language" text,
	"decision" "finding_decision" DEFAULT 'PENDING' NOT NULL,
	"decision_note" text,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contract_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"extraction_id" uuid NOT NULL,
	"playbook_version_id" uuid NOT NULL,
	"status" "contract_review_status" DEFAULT 'RUNNING' NOT NULL,
	"blocked_reason" text,
	"error_code" text,
	"provider" text,
	"model" text,
	"prompt_version" text NOT NULL,
	"summary" text,
	"input_tokens" integer,
	"output_tokens" integer,
	"latency_ms" integer,
	"requested_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"signed_off_by" text,
	"signed_off_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "contract_review_findings" ADD CONSTRAINT "contract_review_findings_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_review_findings" ADD CONSTRAINT "contract_review_findings_review_id_contract_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."contract_reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_review_findings" ADD CONSTRAINT "contract_review_findings_position_id_playbook_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."playbook_positions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_review_findings" ADD CONSTRAINT "contract_review_findings_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_reviews" ADD CONSTRAINT "contract_reviews_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_reviews" ADD CONSTRAINT "contract_reviews_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_reviews" ADD CONSTRAINT "contract_reviews_version_id_document_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."document_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_reviews" ADD CONSTRAINT "contract_reviews_extraction_id_document_extractions_id_fk" FOREIGN KEY ("extraction_id") REFERENCES "public"."document_extractions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_reviews" ADD CONSTRAINT "contract_reviews_playbook_version_id_playbook_versions_id_fk" FOREIGN KEY ("playbook_version_id") REFERENCES "public"."playbook_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_reviews" ADD CONSTRAINT "contract_reviews_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_reviews" ADD CONSTRAINT "contract_reviews_signed_off_by_user_id_fk" FOREIGN KEY ("signed_off_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "findings_review_idx" ON "contract_review_findings" USING btree ("review_id");--> statement-breakpoint
CREATE INDEX "contract_reviews_document_idx" ON "contract_reviews" USING btree ("document_id");--> statement-breakpoint
SELECT lexvyra_secure_tenant_table('contract_reviews');
--> statement-breakpoint
SELECT lexvyra_secure_tenant_table('contract_review_findings');
--> statement-breakpoint
-- A finding's assessment and evidence are a record of what the model produced:
-- the app may only record the human decision on it.
REVOKE UPDATE ON "contract_review_findings" FROM lexvyra_app;
--> statement-breakpoint
GRANT UPDATE (decision, decision_note, decided_by, decided_at) ON "contract_review_findings" TO lexvyra_app;
