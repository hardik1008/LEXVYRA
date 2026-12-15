-- Invitation lookup by secret token, without BYPASSRLS.
-- 0001 defined this as SECURITY DEFINER, but FORCE ROW LEVEL SECURITY applies
-- to the table owner too, so it returned nothing. The lookup now runs as the
-- caller: it scopes a transaction-local setting to the token hash, and two
-- narrow SELECT policies expose exactly that one invitation and its
-- organisation's name. The setting is cleared before the function returns.
DROP FUNCTION IF EXISTS find_invitation_by_token_hash(text);
--> statement-breakpoint
CREATE POLICY invitation_by_token ON "invitations" FOR SELECT
  USING (token_hash = nullif(current_setting('app.invite_hash', true), ''));
--> statement-breakpoint
CREATE POLICY org_by_invitation ON "organizations" FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM "invitations" i
    WHERE i.org_id = organizations.id
      AND i.token_hash = nullif(current_setting('app.invite_hash', true), '')
  ));
--> statement-breakpoint
CREATE FUNCTION find_invitation_by_token_hash(p_hash text)
RETURNS TABLE (id uuid, org_id uuid, org_name text, email text, role member_role, status invitation_status, expires_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN;
  END IF;
  PERFORM set_config('app.invite_hash', p_hash, true);
  RETURN QUERY
    SELECT i.id, i.org_id, o.name, i.email, i.role, i.status, i.expires_at
    FROM invitations i JOIN organizations o ON o.id = i.org_id
    WHERE i.token_hash = p_hash;
  PERFORM set_config('app.invite_hash', '', true);
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION find_invitation_by_token_hash(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION find_invitation_by_token_hash(text) TO lexvyra_app;
