-- Rollback-only rehearsal on exact closed production shape. No business records.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $guard$
BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND NOT rolsuper AND rolcreaterole AND rolbypassrls)
 OR to_regnamespace('bito_portal_private') IS NULL OR to_regnamespace('bito_connect_auth') IS NOT NULL
 OR (SELECT count(*) FROM bito_portal_private.settings)<>1
 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts)
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin AND rolname LIKE 'bito_portal_v2_%')<>7
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)<>7
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_connect_exec_pilot_legal_reader')
 OR to_regclass('bito_portal_private.pilot_legal_evidence') IS NOT NULL
 THEN RAISE EXCEPTION 'Wrong closed pilot baseline'; END IF;
END $guard$;
-- Insert exact reviewed core here, in same transaction. The rehearsal caller
-- must concatenate the pinned core file, never execute a standalone core.
-- PILOT_LEGAL_CORE
DO $verify$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('bito_portal_private.pilot_legal_evidence') AND relrowsecurity AND relforcerowsecurity)
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_connect_exec_pilot_legal_reader' AND (rolcanlogin OR rolbypassrls OR rolsuper OR rolinherit OR rolcreaterole OR rolcreatedb OR rolreplication))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND has_table_privilege(oid,'bito_portal_private.pilot_legal_evidence','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND (has_table_privilege(oid,'bito_portal_private.pilot_legal_evidence','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_function_privilege(oid,'bito_portal_private.runtime_pilot_onboarding(text,text,jsonb)','EXECUTE') OR has_function_privilege(oid,'bito_portal_private.pilot_legal_refs()','EXECUTE') OR has_function_privilege(oid,'bito_portal_private.pilot_legal_valid(uuid,uuid)','EXECUTE')))
 OR EXISTS(SELECT 1 FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolname<>'bito_portal_onboarding_worker' AND has_function_privilege(oid,'bito_portal_private.runtime_pilot_onboarding(text,text,jsonb)','EXECUTE'))
 OR NOT has_function_privilege('bito_portal_onboarding_worker','bito_portal_private.runtime_pilot_onboarding(text,text,jsonb)','EXECUTE')
 OR bito_portal_private.pilot_legal_refs() IS NOT NULL
 OR bito_portal_private.pilot_legal_valid(gen_random_uuid(),gen_random_uuid())
 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 THEN RAISE EXCEPTION 'Pilot legal postcondition failed'; END IF;
END $verify$;
SELECT 'PILOT_LEGAL_STORAGE_CLOSED_REHEARSAL_PASS' AS result;
ROLLBACK;
