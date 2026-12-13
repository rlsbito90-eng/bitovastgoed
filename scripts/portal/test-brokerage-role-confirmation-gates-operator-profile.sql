-- DISPOSABLE review only. No production installer or active login role.
\set ON_ERROR_STOP on
DO $guard$ BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'postgres'
 OR to_regnamespace('bito_portal_private') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL
 THEN RAISE EXCEPTION 'Empty disposable operator profile database required';END IF;
END $guard$;
BEGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE bito_fixture_operator_exec NOLOGIN NOSUPERUSER NOINHERIT NOBYPASSRLS NOCREATEROLE NOCREATEDB;
CREATE ROLE bito_fixture_operator_transport NOLOGIN NOSUPERUSER NOINHERIT NOBYPASSRLS NOCREATEROLE NOCREATEDB;
CREATE SCHEMA auth;
CREATE SCHEMA bito_portal_private;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id),not_after timestamptz);
CREATE TABLE public.user_roles(user_id uuid REFERENCES auth.users(id),role text NOT NULL);
INSERT INTO auth.users VALUES ('20000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002');
INSERT INTO public.user_roles VALUES ('20000000-0000-4000-8000-000000000001','admin'),('20000000-0000-4000-8000-000000000002','medewerker');
INSERT INTO auth.sessions VALUES
 ('20000000-0000-4000-8000-000000000091','20000000-0000-4000-8000-000000000001',NULL),
 ('20000000-0000-4000-8000-000000000092','20000000-0000-4000-8000-000000000001','2000-01-01'),
 ('20000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000002',NULL);
-- Fixture of existing session/admin predicates; no new general-purpose auth function in production.
CREATE FUNCTION bito_portal_private.fixture_operator_admin_session(a uuid,s uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 SELECT EXISTS(SELECT 1 FROM public.user_roles u JOIN auth.sessions x ON x.user_id=u.user_id
 WHERE u.role='admin' AND u.user_id=a AND x.id=s AND (x.not_after IS NULL OR x.not_after>clock_timestamp()))
$fn$;
REVOKE ALL ON FUNCTION bito_portal_private.fixture_operator_admin_session(uuid,uuid) FROM PUBLIC;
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
CREATE POLICY operator_profile_read ON bito_portal_private.operator_profile_revisions FOR SELECT TO bito_fixture_operator_exec USING(true);
CREATE POLICY operator_profile_append ON bito_portal_private.operator_profile_revisions FOR INSERT TO bito_fixture_operator_exec WITH CHECK(true);
REVOKE ALL ON TABLE bito_portal_private.operator_profile_revisions FROM PUBLIC,anon,authenticated,service_role,bito_fixture_operator_transport;
GRANT USAGE ON SCHEMA bito_portal_private TO bito_fixture_operator_exec,bito_fixture_operator_transport;
GRANT SELECT,INSERT ON bito_portal_private.operator_profile_revisions TO bito_fixture_operator_exec;
GRANT EXECUTE ON FUNCTION bito_portal_private.fixture_operator_admin_session(uuid,uuid),bito_portal_private.operator_fields_valid(jsonb) TO bito_fixture_operator_exec;
CREATE FUNCTION bito_portal_private.operator_profile_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN RAISE EXCEPTION 'Immutable profile revision' USING ERRCODE='42501';END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.operator_profile_immutable() FROM PUBLIC;
CREATE TRIGGER operator_profile_no_mutation BEFORE UPDATE OR DELETE ON bito_portal_private.operator_profile_revisions FOR EACH ROW EXECUTE FUNCTION bito_portal_private.operator_profile_immutable();
CREATE TRIGGER operator_profile_no_truncate BEFORE TRUNCATE ON bito_portal_private.operator_profile_revisions FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.operator_profile_immutable();
CREATE FUNCTION bito_portal_private.review_operator_profile_read(a uuid,s uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE profile jsonb;
BEGIN
 IF NOT bito_portal_private.fixture_operator_admin_session(a,s) THEN RAISE EXCEPTION 'internal_actor_required' USING ERRCODE='42501'; END IF;
 SELECT fields||jsonb_build_object('revision',revision) INTO profile FROM bito_portal_private.operator_profile_revisions ORDER BY revision DESC LIMIT 1;
 RETURN jsonb_build_object('status','concept_only','profile',profile);
END $fn$;
CREATE FUNCTION bito_portal_private.review_operator_profile_append(a uuid,s uuid,e integer,f jsonb,confirmed boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE actual integer;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' OR NOT bito_portal_private.fixture_operator_admin_session(a,s) THEN RAISE EXCEPTION 'internal_actor_required' USING ERRCODE='42501'; END IF;
 IF confirmed IS DISTINCT FROM true OR e IS NULL OR e NOT BETWEEN 0 AND 2147483645 OR NOT bito_portal_private.operator_fields_valid(f) THEN RAISE EXCEPTION 'invalid_profile_command' USING ERRCODE='22023';END IF;
 IF NOT pg_try_advisory_xact_lock(781923,1) THEN RAISE EXCEPTION 'profile_busy' USING ERRCODE='55P03';END IF;
 IF NOT bito_portal_private.fixture_operator_admin_session(a,s) THEN RAISE EXCEPTION 'internal_actor_required' USING ERRCODE='42501';END IF;
 SELECT coalesce(max(revision),0) INTO actual FROM bito_portal_private.operator_profile_revisions;
 IF actual<>e THEN RAISE EXCEPTION 'profile_revision_conflict' USING ERRCODE='40001';END IF;
 INSERT INTO bito_portal_private.operator_profile_revisions(revision,fields,recorded_by) VALUES(actual+1,f,a);
 RETURN jsonb_build_object('status','concept_only','profile',f||jsonb_build_object('revision',actual+1));
END $fn$;
GRANT CREATE ON SCHEMA bito_portal_private TO bito_fixture_operator_exec;
ALTER FUNCTION bito_portal_private.review_operator_profile_read(uuid,uuid) OWNER TO bito_fixture_operator_exec;
ALTER FUNCTION bito_portal_private.review_operator_profile_append(uuid,uuid,integer,jsonb,boolean) OWNER TO bito_fixture_operator_exec;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_fixture_operator_exec;
REVOKE ALL ON FUNCTION bito_portal_private.review_operator_profile_read(uuid,uuid),bito_portal_private.review_operator_profile_append(uuid,uuid,integer,jsonb,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_operator_profile_read(uuid,uuid),bito_portal_private.review_operator_profile_append(uuid,uuid,integer,jsonb,boolean) TO bito_fixture_operator_transport;
SET LOCAL ROLE bito_fixture_operator_transport;
DO $test$
DECLARE a uuid:='20000000-0000-4000-8000-000000000001'; s uuid:='20000000-0000-4000-8000-000000000091';
 staff uuid:='20000000-0000-4000-8000-000000000002'; exp uuid:='20000000-0000-4000-8000-000000000092'; ss uuid:='20000000-0000-4000-8000-000000000093';
 f jsonb:='{"legalName":"Fictieve Exploitant BV","place":"Teststad","address":"Teststraat 1","kvk":"12345678","contact":"contact@example.invalid","privacyContact":"privacy@example.invalid"}'; w jsonb;
BEGIN
 IF bito_portal_private.review_operator_profile_read(a,s) IS DISTINCT FROM '{"status":"concept_only","profile":null}'::jsonb THEN RAISE EXCEPTION 'Expected empty profile'; END IF;
 FOR i IN 1..4 LOOP
 BEGIN
  PERFORM bito_portal_private.review_operator_profile_read(CASE WHEN i=1 THEN staff ELSE a END,CASE i WHEN 1 THEN ss WHEN 2 THEN exp WHEN 3 THEN ss ELSE NULL END);
  RAISE EXCEPTION 'Unauthorized read';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 BEGIN PERFORM bito_portal_private.review_operator_profile_append(staff,ss,0,f,true);RAISE EXCEPTION 'Unauthorized write';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_operator_profile_append(a,s,0,f,false);RAISE EXCEPTION 'Unconfirmed write';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_operator_profile_append(a,s,0,f||'{"approval":true}',true);RAISE EXCEPTION 'Unexpected field accepted';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_operator_profile_append(a,s,0,f-'contact',true);RAISE EXCEPTION 'Missing field accepted';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_operator_profile_append(a,s,0,jsonb_set(f,'{kvk}','"not-a-number"'),true);RAISE EXCEPTION 'Invalid KvK accepted';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_operator_profile_append(a,s,0,jsonb_set(f,'{legalName}','"[open]"'),true);RAISE EXCEPTION 'Placeholder accepted';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 w:=bito_portal_private.review_operator_profile_append(a,s,0,f,true);
 IF w IS DISTINCT FROM jsonb_build_object('status','concept_only','profile',f||'{"revision":1}') OR bito_portal_private.review_operator_profile_read(a,s) IS DISTINCT FROM w THEN RAISE EXCEPTION 'First profile not verified';END IF;
 w:=bito_portal_private.review_operator_profile_append(a,s,1,jsonb_set(f,'{address}','"Teststraat 2"'),true);
 IF w->'profile'->>'revision' IS DISTINCT FROM '2' OR bito_portal_private.review_operator_profile_read(a,s) IS DISTINCT FROM w THEN RAISE EXCEPTION 'Second profile not verified';END IF;
 BEGIN PERFORM bito_portal_private.review_operator_profile_append(a,s,1,f,true);RAISE EXCEPTION 'Stale write accepted';EXCEPTION WHEN serialization_failure THEN NULL;END;
 BEGIN PERFORM count(*) FROM bito_portal_private.operator_profile_revisions;RAISE EXCEPTION 'Direct access accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $test$;
RESET ROLE;
DO $acl$
BEGIN
 IF (SELECT count(*) FROM bito_portal_private.operator_profile_revisions)<>2 OR (SELECT fields->>'address' FROM bito_portal_private.operator_profile_revisions WHERE revision=1)<>'Teststraat 1'
 THEN RAISE EXCEPTION 'Profile history changed';END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('bito_fixture_operator_exec','bito_fixture_operator_transport') AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolinherit))
 OR EXISTS(SELECT 1 FROM pg_roles r WHERE rolname IN ('anon','authenticated','service_role','bito_fixture_operator_transport') AND has_table_privilege(r.oid,'bito_portal_private.operator_profile_revisions','SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))
 OR EXISTS(SELECT 1 FROM pg_roles r WHERE rolname IN ('anon','authenticated','service_role') AND (has_function_privilege(r.oid,'bito_portal_private.review_operator_profile_read(uuid,uuid)','EXECUTE') OR has_function_privilege(r.oid,'bito_portal_private.review_operator_profile_append(uuid,uuid,integer,jsonb,boolean)','EXECUTE')))
 OR has_table_privilege('bito_fixture_operator_exec','bito_portal_private.operator_profile_revisions','UPDATE,DELETE,TRUNCATE') THEN RAISE EXCEPTION 'Profile ACL mismatch';END IF;
 BEGIN UPDATE bito_portal_private.operator_profile_revisions SET fields=fields WHERE revision=1;RAISE EXCEPTION 'History overwrite accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN TRUNCATE bito_portal_private.operator_profile_revisions;RAISE EXCEPTION 'History truncate accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $acl$;
ROLLBACK;
SELECT 'OPERATOR_PROFILE_DISPOSABLE_PASS' AS result;
