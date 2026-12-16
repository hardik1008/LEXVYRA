CREATE TYPE "public"."extraction_status" AS ENUM('PROCESSING', 'SUCCEEDED', 'FAILED', 'UNSUPPORTED');--> statement-breakpoint
CREATE TYPE "public"."passage_kind" AS ENUM('HEADING', 'CLAUSE', 'PARAGRAPH');--> statement-breakpoint
CREATE TABLE "document_extractions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"parser" text NOT NULL,
	"parser_version" text NOT NULL,
	"status" "extraction_status" DEFAULT 'PROCESSING' NOT NULL,
	"page_count" integer,
	"passage_count" integer,
	"char_count" integer,
	"source_sha256" char(64) NOT NULL,
	"error_message" text,
	"is_current" boolean DEFAULT false NOT NULL,
	"requested_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "document_passages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"extraction_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"page" integer,
	"kind" "passage_kind" NOT NULL,
	"clause_ref" text,
	"text" text NOT NULL,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', text)) STORED
);
--> statement-breakpoint
ALTER TABLE "document_extractions" ADD CONSTRAINT "document_extractions_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_extractions" ADD CONSTRAINT "document_extractions_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_extractions" ADD CONSTRAINT "document_extractions_version_id_document_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."document_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_extractions" ADD CONSTRAINT "document_extractions_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_passages" ADD CONSTRAINT "document_passages_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_passages" ADD CONSTRAINT "document_passages_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_passages" ADD CONSTRAINT "document_passages_version_id_document_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."document_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_passages" ADD CONSTRAINT "document_passages_extraction_id_document_extractions_id_fk" FOREIGN KEY ("extraction_id") REFERENCES "public"."document_extractions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "extractions_version_idx" ON "document_extractions" USING btree ("version_id");--> statement-breakpoint
CREATE UNIQUE INDEX "extractions_one_current_uq" ON "document_extractions" USING btree ("version_id") WHERE is_current;--> statement-breakpoint
CREATE UNIQUE INDEX "passages_extraction_ordinal_uq" ON "document_passages" USING btree ("extraction_id","ordinal");--> statement-breakpoint
CREATE INDEX "passages_document_idx" ON "document_passages" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "passages_search_idx" ON "document_passages" USING gin ("search");--> statement-breakpoint
-- Reusable: grant the runtime role DML and enforce tenant RLS on a table with org_id.
CREATE OR REPLACE FUNCTION lexvyra_secure_tenant_table(t text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO lexvyra_app', t);
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id())', t);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION lexvyra_secure_tenant_table(text) FROM PUBLIC;
--> statement-breakpoint
SELECT lexvyra_secure_tenant_table('document_extractions');
--> statement-breakpoint
SELECT lexvyra_secure_tenant_table('document_passages');
--> statement-breakpoint
-- Passages are evidence: once written they never change (they are replaced only by a new extraction).
CREATE TRIGGER passages_immutable BEFORE UPDATE ON "document_passages" FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
