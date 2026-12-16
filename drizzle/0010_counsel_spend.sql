CREATE TYPE "public"."invoice_status" AS ENUM('RECEIVED', 'APPROVED', 'DISPUTED', 'PAID');--> statement-breakpoint
CREATE TABLE "counsel_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"firm_id" uuid NOT NULL,
	"matter_id" uuid,
	"invoice_number" text NOT NULL,
	"invoice_date" date NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"currency" char(3) NOT NULL,
	"status" "invoice_status" DEFAULT 'RECEIVED' NOT NULL,
	"notes" text,
	"recorded_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"paid_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "law_firms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "matter_budgets" (
	"matter_id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"currency" char(3) NOT NULL,
	"set_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "counsel_invoices" ADD CONSTRAINT "counsel_invoices_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "counsel_invoices" ADD CONSTRAINT "counsel_invoices_firm_id_law_firms_id_fk" FOREIGN KEY ("firm_id") REFERENCES "public"."law_firms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "counsel_invoices" ADD CONSTRAINT "counsel_invoices_matter_id_matters_id_fk" FOREIGN KEY ("matter_id") REFERENCES "public"."matters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "counsel_invoices" ADD CONSTRAINT "counsel_invoices_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "counsel_invoices" ADD CONSTRAINT "counsel_invoices_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "law_firms" ADD CONSTRAINT "law_firms_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "law_firms" ADD CONSTRAINT "law_firms_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matter_budgets" ADD CONSTRAINT "matter_budgets_matter_id_matters_id_fk" FOREIGN KEY ("matter_id") REFERENCES "public"."matters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matter_budgets" ADD CONSTRAINT "matter_budgets_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matter_budgets" ADD CONSTRAINT "matter_budgets_set_by_user_id_fk" FOREIGN KEY ("set_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "counsel_invoices_number_uq" ON "counsel_invoices" USING btree ("firm_id","invoice_number");--> statement-breakpoint
CREATE INDEX "counsel_invoices_matter_idx" ON "counsel_invoices" USING btree ("matter_id");--> statement-breakpoint
CREATE UNIQUE INDEX "law_firms_name_uq" ON "law_firms" USING btree ("org_id",lower("name"));--> statement-breakpoint
SELECT lexvyra_secure_tenant_table('law_firms');
--> statement-breakpoint
SELECT lexvyra_secure_tenant_table('counsel_invoices');
--> statement-breakpoint
SELECT lexvyra_secure_tenant_table('matter_budgets');
--> statement-breakpoint
ALTER TABLE "counsel_invoices" ADD CONSTRAINT invoice_amount_positive CHECK (amount > 0);
--> statement-breakpoint
ALTER TABLE "counsel_invoices" ADD CONSTRAINT invoice_currency_format CHECK (currency ~ '^[A-Z]{3}$');
--> statement-breakpoint
-- Four eyes: whoever records an invoice cannot approve or dispute it.
ALTER TABLE "counsel_invoices" ADD CONSTRAINT invoice_review_not_recorder CHECK (reviewed_by IS NULL OR reviewed_by <> recorded_by);
--> statement-breakpoint
ALTER TABLE "matter_budgets" ADD CONSTRAINT budget_amount_positive CHECK (amount > 0);
