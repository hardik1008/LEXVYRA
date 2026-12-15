-- LEXVYRA security migration
-- Defence-in-depth controls enforced by PostgreSQL itself:
--   1. Row-level security isolating every tenant table by organisation.
--   2. Least-privilege grants for the runtime role `lexvyra_app`.
--   3. Append-only audit events.
--   4. Immutability of activated playbook / policy versions and stored document versions.
--   5. Legal-hold protection against deletion.
-- The runtime role must NOT own these tables and must NOT have BYPASSRLS.

CREATE OR REPLACE FUNCTION app_org_id() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.org_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_user_id() RETURNS text
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;
--> statement-breakpoint

-- ---------------------------------------------------------------- grants
GRANT USAGE ON SCHEMA public TO lexvyra_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "user", "session", "account", "verification", "rate_limit" TO lexvyra_app;
--> statement-breakpoint
GRANT SELECT ON "jurisdictions", "jurisdiction_packs" TO lexvyra_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "organizations", "memberships", "invitations", "company_profiles" TO lexvyra_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON "audit_events" TO lexvyra_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON
  "corporate_entities", "entity_relationships",
  "playbooks", "playbook_versions", "playbook_positions",
  "approval_policies", "approval_policy_versions", "approval_requests", "approval_decisions",
  "memory_records", "memory_conflicts",
  "matters", "matter_participants", "matter_tasks", "matter_notes", "matter_events",
  "documents", "document_versions", "document_access_grants", "matter_documents",
  "obligations", "ai_executions"
TO lexvyra_app;
--> statement-breakpoint

-- ---------------------------------------------------------------- RLS: organisations & memberships
ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "organizations" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY org_select ON "organizations" FOR SELECT USING (
  id = app_org_id() OR EXISTS (
    SELECT 1 FROM "memberships" m
    WHERE m.org_id = organizations.id AND m.user_id = app_user_id() AND m.status = 'ACTIVE'
  )
);
--> statement-breakpoint
CREATE POLICY org_insert ON "organizations" FOR INSERT WITH CHECK (id = app_org_id() AND created_by = app_user_id());
--> statement-breakpoint
CREATE POLICY org_update ON "organizations" FOR UPDATE USING (id = app_org_id()) WITH CHECK (id = app_org_id());
--> statement-breakpoint

ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "memberships" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY membership_select ON "memberships" FOR SELECT USING (org_id = app_org_id() OR user_id = app_user_id());
--> statement-breakpoint
CREATE POLICY membership_insert ON "memberships" FOR INSERT WITH CHECK (org_id = app_org_id());
--> statement-breakpoint
CREATE POLICY membership_update ON "memberships" FOR UPDATE USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id());
--> statement-breakpoint

-- ---------------------------------------------------------------- RLS: audit (append-only)
ALTER TABLE "audit_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "audit_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY audit_select ON "audit_events" FOR SELECT USING (org_id = app_org_id());
--> statement-breakpoint
CREATE POLICY audit_insert ON "audit_events" FOR INSERT WITH CHECK (
  (org_id IS NULL OR org_id = app_org_id())
);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% on % is not permitted', TG_OP, TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;
--> statement-breakpoint
CREATE TRIGGER audit_events_append_only BEFORE UPDATE OR DELETE ON "audit_events"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
--> statement-breakpoint

-- ---------------------------------------------------------------- RLS: generic tenant tables
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'invitations', 'company_profiles',
    'corporate_entities', 'entity_relationships',
    'playbooks', 'playbook_versions', 'playbook_positions',
    'approval_policies', 'approval_policy_versions', 'approval_requests', 'approval_decisions',
    'memory_records', 'memory_conflicts',
    'matters', 'matter_participants', 'matter_tasks', 'matter_notes', 'matter_events',
    'documents', 'document_versions', 'document_access_grants', 'matter_documents',
    'obligations', 'ai_executions'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (org_id = app_org_id()) WITH CHECK (org_id = app_org_id())', t);
  END LOOP;
END $$;
--> statement-breakpoint

-- ---------------------------------------------------------------- invitation lookup
-- An invitee is not yet a member, so RLS hides the invitation from them. This
-- narrowly scoped SECURITY DEFINER function returns a single invitation by the
-- SHA-256 hash of its secret token and nothing else.
CREATE OR REPLACE FUNCTION find_invitation_by_token_hash(p_hash text)
RETURNS TABLE (id uuid, org_id uuid, org_name text, email text, role member_role, status invitation_status, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT i.id, i.org_id, o.name, i.email, i.role, i.status, i.expires_at
  FROM invitations i JOIN organizations o ON o.id = i.org_id
  WHERE i.token_hash = p_hash
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION find_invitation_by_token_hash(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION find_invitation_by_token_hash(text) TO lexvyra_app;
--> statement-breakpoint

-- ---------------------------------------------------------------- immutability: versions
CREATE OR REPLACE FUNCTION guard_version_row() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Activated versions cannot be deleted' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'DRAFT' THEN
    RETURN NEW;
  END IF;
  -- Only ACTIVE -> SUPERSEDED (with superseded_at) is permitted after activation.
  IF OLD.status = 'ACTIVE' AND NEW.status = 'SUPERSEDED'
     AND NEW.version_number = OLD.version_number
     AND NEW.activated_at IS NOT DISTINCT FROM OLD.activated_at
     AND NEW.activated_by IS NOT DISTINCT FROM OLD.activated_by THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Activated versions are immutable' USING ERRCODE = 'insufficient_privilege';
END $$;
--> statement-breakpoint
CREATE TRIGGER playbook_versions_guard BEFORE UPDATE OR DELETE ON "playbook_versions"
  FOR EACH ROW EXECUTE FUNCTION guard_version_row();
--> statement-breakpoint
CREATE TRIGGER policy_versions_guard BEFORE UPDATE OR DELETE ON "approval_policy_versions"
  FOR EACH ROW EXECUTE FUNCTION guard_version_row();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION policy_definition_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'DRAFT' AND NEW.definition IS DISTINCT FROM OLD.definition THEN
    RAISE EXCEPTION 'Activated policy definitions are immutable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER policy_definition_guard BEFORE UPDATE ON "approval_policy_versions"
  FOR EACH ROW EXECUTE FUNCTION policy_definition_frozen();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION guard_playbook_position() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_status version_status;
BEGIN
  SELECT status INTO v_status FROM playbook_versions
   WHERE id = COALESCE(NEW.version_id, OLD.version_id);
  IF v_status IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'Positions of an activated playbook version are immutable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER playbook_positions_guard BEFORE INSERT OR UPDATE OR DELETE ON "playbook_positions"
  FOR EACH ROW EXECUTE FUNCTION guard_playbook_position();
--> statement-breakpoint

-- ---------------------------------------------------------------- immutability: document versions
CREATE OR REPLACE FUNCTION guard_document_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'AVAILABLE' THEN
      RAISE EXCEPTION 'Available document versions cannot be deleted' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.storage_key IS DISTINCT FROM OLD.storage_key
     OR NEW.document_id IS DISTINCT FROM OLD.document_id
     OR NEW.version_number IS DISTINCT FROM OLD.version_number
     OR NEW.uploaded_by IS DISTINCT FROM OLD.uploaded_by THEN
    RAISE EXCEPTION 'Document version identity is immutable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status = 'AVAILABLE' AND (
       NEW.sha256 IS DISTINCT FROM OLD.sha256
    OR NEW.size_bytes IS DISTINCT FROM OLD.size_bytes
    OR NEW.status NOT IN ('AVAILABLE', 'INTEGRITY_FAILED', 'QUARANTINED')) THEN
    RAISE EXCEPTION 'Available document versions are immutable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER document_versions_guard BEFORE UPDATE OR DELETE ON "document_versions"
  FOR EACH ROW EXECUTE FUNCTION guard_document_version();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION guard_legal_hold() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.legal_hold THEN
    RAISE EXCEPTION 'Document is under legal hold' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.legal_hold AND NEW.status = 'DELETION_PENDING' THEN
    RAISE EXCEPTION 'Document is under legal hold' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER documents_legal_hold_guard BEFORE UPDATE OR DELETE ON "documents"
  FOR EACH ROW EXECUTE FUNCTION guard_legal_hold();
--> statement-breakpoint

-- ---------------------------------------------------------------- integrity constraints
ALTER TABLE "entity_relationships" ADD CONSTRAINT entity_rel_not_self CHECK (parent_entity_id <> child_entity_id);
--> statement-breakpoint
ALTER TABLE "entity_relationships" ADD CONSTRAINT entity_rel_pct CHECK (ownership_percentage IS NULL OR (ownership_percentage > 0 AND ownership_percentage <= 100));
--> statement-breakpoint
ALTER TABLE "company_profiles" ADD CONSTRAINT company_fye_month CHECK (fiscal_year_end_month IS NULL OR fiscal_year_end_month BETWEEN 1 AND 12);
--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT doc_version_size CHECK (size_bytes >= 0);
--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT doc_version_sha CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$');
--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT doc_version_available_has_hash CHECK (status <> 'AVAILABLE' OR sha256 IS NOT NULL);
--> statement-breakpoint
ALTER TABLE "approval_decisions" ADD CONSTRAINT decision_reason_present CHECK (length(trim(reason)) > 0);
--> statement-breakpoint
ALTER TABLE "obligations" ADD CONSTRAINT obligation_reminder CHECK (reminder_days_before BETWEEN 0 AND 365);
--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT org_currency_upper CHECK (default_currency ~ '^[A-Z]{3}$');
--> statement-breakpoint
CREATE UNIQUE INDEX one_active_playbook_version ON "playbook_versions" (playbook_id) WHERE status = 'ACTIVE';
--> statement-breakpoint
CREATE UNIQUE INDEX one_active_policy_version ON "approval_policy_versions" (policy_id) WHERE status = 'ACTIVE';
--> statement-breakpoint
CREATE UNIQUE INDEX one_primary_entity ON "corporate_entities" (org_id) WHERE is_primary;
