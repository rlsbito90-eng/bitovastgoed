// Production-shaped exact DDL rehearsal in disposable postgres only.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const load=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const packageSql=load('./review-operator-profile-production-rollback.sql');
const anchor='-- BEGIN SHARED PROFILE DDL\n',end='-- END SHARED PROFILE DDL';
assert.equal(packageSql.split(anchor).length,2);
assert.ok(packageSql.trimEnd().endsWith("SELECT 'OPERATOR_PROFILE_PRODUCTION_ROLLBACK_PASS' AS result;"));
assert.ok(packageSql.includes('\nROLLBACK;\n'));
const body=packageSql.split(anchor)[1].split(end)[0];
assert.ok(body.includes('runtime_internal_session_exists(a,s)'));
assert.ok(!/\b(?:CREATE ROLE|ALTER ROLE|LOGIN|BYPASSRLS|COMMIT)\b/.test(body));
const prior=load('./test-brokerage-role-confirmation-gates-operator-profile.sql');
const tail=prior.slice(prior.indexOf('SET LOCAL ROLE bito_fixture_operator_transport;')).replaceAll('bito_fixture_operator_exec','bito_connect_exec_legal_admin_executor').replaceAll('bito_fixture_operator_transport','bito_portal_v2_legal').replaceAll('review_operator_profile_read','runtime_operator_profile_read').replaceAll('review_operator_profile_append','runtime_operator_profile_append');
const prefix=`
DO $guard$ BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'postgres'
 OR to_regnamespace('bito_portal_private') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL
 THEN RAISE EXCEPTION 'Empty disposable profile database required';END IF;
END $guard$;
BEGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE bito_fixture_unrelated NOLOGIN;
CREATE ROLE bito_fixture_installer NOLOGIN NOSUPERUSER CREATEROLE BYPASSRLS INHERIT NOCREATEDB NOREPLICATION;
CREATE ROLE bito_connect_exec_legal_admin_executor NOLOGIN NOSUPERUSER NOINHERIT NOBYPASSRLS NOCREATEROLE NOCREATEDB;
CREATE ROLE bito_portal_v2_legal NOLOGIN NOSUPERUSER NOINHERIT NOBYPASSRLS NOCREATEROLE NOCREATEDB;
GRANT bito_connect_exec_legal_admin_executor TO bito_fixture_installer WITH ADMIN FALSE, INHERIT TRUE, SET TRUE;
CREATE SCHEMA auth AUTHORIZATION bito_fixture_installer;
CREATE SCHEMA bito_portal_private AUTHORIZATION bito_fixture_installer;
CREATE TYPE public.app_role AS ENUM ('admin','medewerker');
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id),not_after timestamptz);
CREATE TABLE public.user_roles(user_id uuid REFERENCES auth.users(id),role public.app_role NOT NULL);
INSERT INTO auth.users VALUES ('20000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002');
INSERT INTO public.user_roles VALUES ('20000000-0000-4000-8000-000000000001','admin'),('20000000-0000-4000-8000-000000000002','medewerker');
INSERT INTO auth.sessions VALUES
 ('20000000-0000-4000-8000-000000000091','20000000-0000-4000-8000-000000000001',NULL),
 ('20000000-0000-4000-8000-000000000092','20000000-0000-4000-8000-000000000001','2000-01-01'),
 ('20000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000002',NULL);
ALTER TABLE auth.users OWNER TO bito_fixture_installer;
ALTER TABLE auth.sessions OWNER TO bito_fixture_installer;
ALTER TABLE public.user_roles OWNER TO bito_fixture_installer;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.has_role(_user_id uuid,_role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$function$;
CREATE FUNCTION bito_portal_private.runtime_internal_session_exists(p_user uuid,p_session uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
 select exists(select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user and (s.not_after is null or s.not_after>now()))
$function$;
ALTER FUNCTION public.has_role(uuid,public.app_role) OWNER TO bito_fixture_installer;
ALTER FUNCTION bito_portal_private.runtime_internal_session_exists(uuid,uuid) OWNER TO bito_fixture_installer;
REVOKE ALL ON FUNCTION public.has_role(uuid,public.app_role),bito_portal_private.runtime_internal_session_exists(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_role(uuid,public.app_role) TO bito_connect_exec_legal_admin_executor;
GRANT USAGE ON SCHEMA bito_portal_private TO bito_connect_exec_legal_admin_executor,bito_portal_v2_legal;
SET SESSION AUTHORIZATION bito_fixture_installer;
DO $check$ BEGIN IF current_user<>session_user OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR NOT rolbypassrls OR NOT rolcreaterole)) THEN RAISE EXCEPTION 'Wrong installer';END IF;END $check$;
ALTER DEFAULT PRIVILEGES IN SCHEMA bito_portal_private GRANT SELECT,INSERT,UPDATE ON TABLES TO anon,bito_fixture_unrelated;
ALTER DEFAULT PRIVILEGES IN SCHEMA bito_portal_private GRANT EXECUTE ON FUNCTIONS TO authenticated,bito_fixture_unrelated;
`;
const check=`
DO $verify$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_fixture_unrelated' AND (has_table_privilege(oid,'bito_portal_private.operator_profile_revisions','SELECT,INSERT,UPDATE') OR has_function_privilege(oid,'bito_portal_private.runtime_operator_profile_read(uuid,uuid)','EXECUTE') OR has_function_privilege(oid,'bito_portal_private.runtime_operator_profile_append(uuid,uuid,integer,jsonb,boolean)','EXECUTE') OR has_function_privilege(oid,'bito_portal_private.operator_fields_valid(jsonb)','EXECUTE')))
 THEN RAISE EXCEPTION 'Unexpected default grant';END IF;
 IF has_table_privilege('bito_connect_exec_legal_admin_executor','public.user_roles','SELECT') OR has_function_privilege('bito_portal_v2_legal','public.has_role(uuid,public.app_role)','EXECUTE') OR has_function_privilege('bito_portal_v2_legal','bito_portal_private.runtime_internal_session_exists(uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Auth rights widened';END IF;
END $verify$;
RESET SESSION AUTHORIZATION;
`;
const result=spawnSync('psql',['-X','-v','ON_ERROR_STOP=1'],{input:prefix+body+check+tail,encoding:'utf8',env:process.env,maxBuffer:4*1024*1024});
process.stdout.write(result.stdout??'');process.stderr.write(result.stderr??'');
assert.equal(result.status,0);
assert.ok(result.stdout.includes('OPERATOR_PROFILE_DISPOSABLE_PASS'));
console.log('OPERATOR_PROFILE_PRODUCTION_SHAPED_PASS');
