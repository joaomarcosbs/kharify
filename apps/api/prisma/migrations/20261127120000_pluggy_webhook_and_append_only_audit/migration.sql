-- 1. The audit trail becomes append-only for the API: read and insert, never update or delete.
--    (Deleting an organization still removes its logs: cascading deletes bypass RLS.)
DROP POLICY IF EXISTS organization_isolation_policy ON audit_logs;
DROP POLICY IF EXISTS audit_logs_select_policy ON audit_logs;
DROP POLICY IF EXISTS audit_logs_insert_policy ON audit_logs;
CREATE POLICY audit_logs_select_policy ON audit_logs
  FOR SELECT
  USING (organization_id = current_org_id());
CREATE POLICY audit_logs_insert_policy ON audit_logs
  FOR INSERT
  WITH CHECK (organization_id = current_org_id());

-- 2. Webhooks only know the Pluggy item id, but RLS hides pluggy_items until the
--    organization is known. This function (runs with the owner's rights, which must be a
--    role that is not subject to RLS, e.g. the migration superuser) answers exactly one
--    question: which organization owns this item?
CREATE OR REPLACE FUNCTION pluggy_item_organization(item_id TEXT) RETURNS UUID AS $$
  SELECT organization_id FROM pluggy_items WHERE pluggy_item_id = item_id LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION pluggy_item_organization(TEXT) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'kharify_app') THEN
    GRANT EXECUTE ON FUNCTION pluggy_item_organization(TEXT) TO kharify_app;
  END IF;
END
$$;
