CREATE TYPE "public"."governance_kind" AS ENUM('BOARD_MEETING', 'SHAREHOLDER_MEETING', 'WRITTEN_RESOLUTION', 'STATUTORY_FILING', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."officer_role" AS ENUM('DIRECTOR', 'SECRETARY', 'OFFICER', 'AUTHORISED_SIGNATORY');--> statement-breakpoint
CREATE TABLE "entity_officers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"entity_id" uuid NOT NULL,
	"person_name" text NOT NULL,
	"role" "officer_role" NOT NULL,
	"appointed_on" date,
	"ceased_on" date,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "governance_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"entity_id" uuid NOT NULL,
	"kind" "governance_kind" NOT NULL,
	"title" text NOT NULL,
	"held_on" date NOT NULL,
	"summary" text,
	"document_id" uuid,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "entity_officers" ADD CONSTRAINT "entity_officers_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entity_officers" ADD CONSTRAINT "entity_officers_entity_id_corporate_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."corporate_entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entity_officers" ADD CONSTRAINT "entity_officers_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "governance_records" ADD CONSTRAINT "governance_records_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "governance_records" ADD CONSTRAINT "governance_records_entity_id_corporate_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."corporate_entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "governance_records" ADD CONSTRAINT "governance_records_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "governance_records" ADD CONSTRAINT "governance_records_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "entity_officers_entity_idx" ON "entity_officers" USING btree ("entity_id");--> statement-breakpoint
CREATE INDEX "governance_records_entity_idx" ON "governance_records" USING btree ("entity_id","held_on");--> statement-breakpoint
SELECT lexvyra_secure_tenant_table('entity_officers');
--> statement-breakpoint
SELECT lexvyra_secure_tenant_table('governance_records');
--> statement-breakpoint
ALTER TABLE "entity_officers" ADD CONSTRAINT officer_dates CHECK (ceased_on IS NULL OR appointed_on IS NULL OR ceased_on >= appointed_on);
