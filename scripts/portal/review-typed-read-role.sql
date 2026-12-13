-- Review fixture only. No action locks in the stable read projection.
DO $guard$ BEGIN
 IF current_database() NOT IN ('portal_ci','typed_render_review') OR current_user<>session_user
 THEN RAISE EXCEPTION 'Disposable read role fixture required';END IF;
END $guard$;
CREATE FUNCTION bito_portal_private.review_typed_read_role(p_object uuid,p_now timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE refs jsonb; c record;
BEGIN
 refs:=bito_portal_private.review_role_required_refs(p_object,p_now);
 SELECT * INTO c FROM bito_portal_private.brokerage_role_confirmations WHERE object_id=p_object ORDER BY confirmed_at DESC,id DESC LIMIT 1;
 IF refs IS NULL OR NOT FOUND OR (to_jsonb(c)-'id'-'confirmed_by'-'confirmed_at') IS DISTINCT FROM refs OR c.confirmed_at>p_now THEN
  RAISE EXCEPTION 'role_confirmation_required' USING ERRCODE='42501';
 END IF;
 RETURN refs;
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_read_role(uuid,timestamptz) FROM PUBLIC;
