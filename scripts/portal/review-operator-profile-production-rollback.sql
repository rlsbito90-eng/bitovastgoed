-- Production-shaped, rollback-only review package; never a permanent migration.
-- No credentials, role activation, document changes or new login roles.
-- Source guard is deliberately checked against the actual installed predicates.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
DO $guard$
BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR to_regclass('bito_portal_private.operator_profile_revisions') IS NOT NULL
 OR to_regprocedure('bito_portal_private.runtime_operator_profile_read(uuid,uuid)') IS NOT NULL
 OR to_regprocedure('bito_portal_private.runtime_operator_profile_append(uuid,uuid,integer,jsonb,boolean)') IS NOT NULL
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.has_role(uuid,public.app_role)'::regprocedure) IS DISTINCT FROM 'dae5cfc5a8d92461a428f6702e4e65af'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='bito_portal_private.runtime_internal_session_exists(uuid,uuid)'::regprocedure) IS DISTINCT FROM '5187814f83335530073193345ba3454f'
 OR (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_connect_exec_legal_admin_executor','bito_portal_v2_legal') AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND rolcanlogin=(rolname='bito_portal_v2_legal') AND has_schema_privilege(oid,'bito_portal_private','USAGE') AND NOT has_schema_privilege(oid,'bito_portal_private','CREATE'))<>2
 OR NOT has_function_privilege('bito_connect_exec_legal_admin_executor','public.has_role(uuid,public.app_role)','EXECUTE')
 OR has_function_privilege('bito_portal_v2_legal','public.has_role(uuid,public.app_role)','EXECUTE')
 OR has_function_privilege('bito_portal_v2_legal','bito_portal_private.runtime_internal_session_exists(uuid,uuid)','EXECUTE')
 OR NOT pg_has_role(current_user,'bito_connect_exec_legal_admin_executor','SET')
 OR (SELECT enabled FROM bito_portal_private.settings WHERE singleton) IS DISTINCT FROM false
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_reviews)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_template_versions)
 OR EXISTS(SELECT 1 FROM bito_portal_private.agreement_document_releases)
 OR EXISTS(SELECT 1 FROM bito_portal_private.accounts)
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname LIKE 'bito_role_session_%' AND rolcanlogin)
 THEN RAISE EXCEPTION 'Production-shaped profile preconditions not satisfied';END IF;
END $guard$;
-- BEGIN SHARED PROFILE DDL
CREATE FUNCTION bito_portal_private.operator_fields_valid(f jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE k text; v text; lim integer;
BEGIN
 IF jsonb_typeof(f) IS DISTINCT FROM 'object' THEN RETURN false;END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(f))<>6 OR NOT(f ?& ARRAY['legalName','place','address','kvk','contact','privacyContact']) THEN RETURN false; END IF;
 FOR k IN SELECT jsonb_object_keys(f) LOOP
  IF jsonb_typeof(f->k) IS DISTINCT FROM 'string' THEN RETURN false;END IF;
  v:=f->>k;
  lim:=CASE k WHEN 'legalName' THEN 200 WHEN 'place' THEN 120 WHEN 'kvk' THEN 8 ELSE 300 END;
  IF v IS NULL OR length(v) NOT BETWEEN 1 AND lim OR v<>btrim(v) OR v~'[[:cntrl:]]' OR position('[' in v)>0 OR position(']' in v)>0 OR position('{' in v)>0 OR position('}' in v)>0 THEN RETURN false; END IF;
 END LOOP;
 RETURN (f->>'kvk')~'^[0-9]{8}$';
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.operator_fields_valid(jsonb) FROM PUBLIC;
CREATE TABLE bito_portal_private.operator_profile_revisions(
 revision integer PRIMARY KEY CHECK(revision BETWEEN 1 AND 2147483646),
 fields jsonb NOT NULL CHECK(bito_portal_private.operator_fields_valid(fields)),
 recorded_by uuid NOT NULL REFERENCES auth.users(id),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE bito_portal_private.operator_profile_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.operator_profile_revisions FORCE ROW LEVEL SECURITY;
CREATE POLICY operator_profile_read ON bito_portal_private.operator_profile_revisions FOR SELECT TO bito_connect_exec_legal_admin_executor USING(true);
CREATE POLICY operator_profile_append ON bito_portal_private.operator_profile_revisions FOR INSERT TO bito_connect_exec_legal_admin_executor WITH CHECK(true);
REVOKE ALL ON TABLE bito_portal_private.operator_profile_revisions FROM PUBLIC,anon,authenticated,service_role,bito_portal_v2_legal;
GRANT SELECT,INSERT ON bito_portal_private.operator_profile_revisions TO bito_connect_exec_legal_admin_executor;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_internal_session_exists(uuid,uuid),bito_portal_private.operator_fields_valid(jsonb) TO bito_connect_exec_legal_admin_executor;
CREATE FUNCTION bito_portal_private.operator_profile_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN RAISE EXCEPTION 'Immutable profile revision' USING ERRCODE='42501';END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.operator_profile_immutable() FROM PUBLIC;
CREATE TRIGGER operator_profile_no_mutation BEFORE UPDATE OR DELETE ON bito_portal_private.operator_profile_revisions FOR EACH ROW EXECUTE FUNCTION bito_portal_private.operator_profile_immutable();
CREATE TRIGGER operator_profile_no_truncate BEFORE TRUNCATE ON bito_portal_private.operator_profile_revisions FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.operator_profile_immutable();
CREATE FUNCTION bito_portal_private.runtime_operator_profile_read(a uuid,s uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE profile jsonb;
BEGIN
 IF (public.has_role(a,'admin'::public.app_role) AND bito_portal_private.runtime_internal_session_exists(a,s)) IS DISTINCT FROM true THEN RAISE EXCEPTION 'internal_actor_required' USING ERRCODE='42501'; END IF;
 SELECT fields||jsonb_build_object('revision',revision) INTO profile FROM bito_portal_private.operator_profile_revisions ORDER BY revision DESC LIMIT 1;
 RETURN jsonb_build_object('status','concept_only','profile',profile);
END $fn$;
CREATE FUNCTION bito_portal_private.runtime_operator_profile_append(a uuid,s uuid,e integer,f jsonb,confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE actual integer;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' OR (public.has_role(a,'admin'::public.app_role) AND bito_portal_private.runtime_internal_session_exists(a,s)) IS DISTINCT FROM true THEN RAISE EXCEPTION 'internal_actor_required' USING ERRCODE='42501'; END IF;
 IF confirmed IS DISTINCT FROM true OR e IS NULL OR e NOT BETWEEN 0 AND 2147483645 OR NOT bito_portal_private.operator_fields_valid(f) THEN RAISE EXCEPTION 'invalid_profile_command' USING ERRCODE='22023';END IF;
 IF NOT pg_try_advisory_xact_lock(781923,1) THEN RAISE EXCEPTION 'profile_busy' USING ERRCODE='55P03';END IF;
 IF (public.has_role(a,'admin'::public.app_role) AND bito_portal_private.runtime_internal_session_exists(a,s)) IS DISTINCT FROM true THEN RAISE EXCEPTION 'internal_actor_required' USING ERRCODE='42501';END IF;
 SELECT coalesce(max(revision),0) INTO actual FROM bito_portal_private.operator_profile_revisions;
 IF actual<>e THEN RAISE EXCEPTION 'profile_revision_conflict' USING ERRCODE='40001';END IF;
 INSERT INTO bito_portal_private.operator_profile_revisions(revision,fields,recorded_by) VALUES(actual+1,f,a);
 RETURN jsonb_build_object('status','concept_only','profile',f||jsonb_build_object('revision',actual+1));
END $fn$;
GRANT CREATE ON SCHEMA bito_portal_private TO bito_connect_exec_legal_admin_executor;
ALTER FUNCTION bito_portal_private.runtime_operator_profile_read(uuid,uuid) OWNER TO bito_connect_exec_legal_admin_executor;
ALTER FUNCTION bito_portal_private.runtime_operator_profile_append(uuid,uuid,integer,jsonb,boolean) OWNER TO bito_connect_exec_legal_admin_executor;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_connect_exec_legal_admin_executor;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_operator_profile_read(uuid,uuid),bito_portal_private.runtime_operator_profile_append(uuid,uuid,integer,jsonb,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_operator_profile_read(uuid,uuid),bito_portal_private.runtime_operator_profile_append(uuid,uuid,integer,jsonb,boolean) TO bito_portal_v2_legal;
DO $restrict$
DECLARE x record;
BEGIN
 FOR x IN SELECT DISTINCT a.grantee, c.oid::regclass AS target FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE c.oid='bito_portal_private.operator_profile_revisions'::regclass AND a.grantee<>c.relowner AND a.grantee<>(SELECT oid FROM pg_roles WHERE rolname='bito_connect_exec_legal_admin_executor') LOOP
  EXECUTE format('REVOKE ALL ON TABLE %s FROM %s',x.target,CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(x.grantee)) END);
 END LOOP;
 FOR x IN SELECT DISTINCT a.grantee,p.oid::regprocedure AS target FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid IN ('bito_portal_private.operator_fields_valid(jsonb)'::regprocedure,'bito_portal_private.operator_profile_immutable()'::regprocedure,'bito_portal_private.runtime_operator_profile_read(uuid,uuid)'::regprocedure,'bito_portal_private.runtime_operator_profile_append(uuid,uuid,integer,jsonb,boolean)'::regprocedure) AND a.grantee<>p.proowner AND NOT (p.proname='operator_fields_valid' AND a.grantee=(SELECT oid FROM pg_roles WHERE rolname='bito_connect_exec_legal_admin_executor')) AND NOT (p.proname IN ('runtime_operator_profile_read','runtime_operator_profile_append') AND a.grantee=(SELECT oid FROM pg_roles WHERE rolname='bito_portal_v2_legal')) LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %s',x.target,CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(x.grantee)) END);
 END LOOP;
END $restrict$;
-- END SHARED PROFILE DDL
DO $checks$
BEGIN
 IF EXISTS(SELECT 1 FROM bito_portal_private.operator_profile_revisions)
 OR EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname IN ('anon','authenticated','service_role','bito_portal_v2_legal') AND (has_table_privilege(r.oid,'bito_portal_private.operator_profile_revisions','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(r.oid,'bito_portal_private.operator_profile_revisions','SELECT,INSERT,UPDATE,REFERENCES')))
 OR EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname IN ('anon','authenticated','service_role') AND (has_function_privilege(r.oid,'bito_portal_private.runtime_operator_profile_read(uuid,uuid)','EXECUTE') OR has_function_privilege(r.oid,'bito_portal_private.runtime_operator_profile_append(uuid,uuid,integer,jsonb,boolean)','EXECUTE')))
 OR NOT has_function_privilege('bito_portal_v2_legal','bito_portal_private.runtime_operator_profile_read(uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('bito_portal_v2_legal','bito_portal_private.runtime_operator_profile_append(uuid,uuid,integer,jsonb,boolean)','EXECUTE')
 OR has_table_privilege('bito_connect_exec_legal_admin_executor','bito_portal_private.operator_profile_revisions','UPDATE,DELETE,TRUNCATE')
 OR has_schema_privilege('bito_connect_exec_legal_admin_executor','bito_portal_private','CREATE')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname LIKE 'bito_role_session_%' AND rolcanlogin)
 THEN RAISE EXCEPTION 'Profile security check failed';END IF;
 -- No real session details or fictional identities created in production.
 BEGIN PERFORM bito_portal_private.runtime_operator_profile_read('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000000');RAISE EXCEPTION 'Invalid session permitted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $checks$;
ROLLBACK;
SELECT 'OPERATOR_PROFILE_PRODUCTION_ROLLBACK_PASS' AS result;
