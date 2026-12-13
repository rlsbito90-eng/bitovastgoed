-- Pre-review restoration only. Never remove recorded legal evidence.
BEGIN;
SET LOCAL lock_timeout='1s';
SET LOCAL statement_timeout='30s';
DO $guard$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_reviews)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_versions)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases)
 OR EXISTS(SELECT 1 FROM bito_portal_private.terms_evidence)
 OR (SELECT count(*) FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace)<>171
 OR (SELECT count(*) FROM pg_proc WHERE oid IN ('bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb)'::regprocedure,'bito_portal_private.review_pilot_release_impl(uuid,text,integer,uuid,uuid)'::regprocedure,'bito_portal_private.review_pilot_template_impl(uuid,jsonb)'::regprocedure) AND proowner='bito_connect_exec_legal_admin_executor'::regrole AND prosecdef)<>3
 THEN RAISE EXCEPTION 'Document restoration requires closed pre-review state';END IF;
END $guard$;
SET LOCAL ROLE bito_connect_exec_legal_admin_executor;
DROP FUNCTION bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb);
DROP FUNCTION bito_portal_private.review_pilot_release_impl(uuid,text,integer,uuid,uuid);
DROP FUNCTION bito_portal_private.review_pilot_template_impl(uuid,jsonb);
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid) TO bito_portal_legal_admin,bito_portal_v2_legal;
RESET ROLE;
DO $verified$ BEGIN
 IF (SELECT count(*) FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace)<>168
 OR NOT has_function_privilege('bito_portal_v2_legal','bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('bito_portal_legal_admin','bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid)','EXECUTE')
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='bito_portal_private'::regnamespace AND (has_function_privilege('anon',oid,'EXECUTE') OR has_function_privilege('authenticated',oid,'EXECUTE')))
 THEN RAISE EXCEPTION 'Document restoration verification failed';END IF;
END $verified$;
SELECT 'pre-review document route restored' AS result;
COMMIT;
