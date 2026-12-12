\set ON_ERROR_STOP on
DO $guard$
BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'postgres'
 OR to_regnamespace('bito_portal_private') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL
 THEN RAISE EXCEPTION 'Disposable empty test database required'; END IF;
END $guard$;
BEGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE bito_portal_brokerage_read NOLOGIN;
CREATE ROLE bito_portal_brokerage_write NOLOGIN;
CREATE SCHEMA auth;
CREATE SCHEMA bito_portal_private;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE public.user_roles(user_id uuid REFERENCES auth.users(id),role text NOT NULL);
CREATE TABLE public.relaties(id uuid PRIMARY KEY,soft_deleted_at timestamptz);
CREATE TABLE public.objecten(id uuid PRIMARY KEY,soft_deleted_at timestamptz,is_archived boolean NOT NULL DEFAULT false,verkoper_relatie_id uuid REFERENCES public.relaties(id),eigenaar_relatie_id uuid REFERENCES public.relaties(id));
CREATE TABLE bito_portal_private.agreement_template_drafts(
 template_key text PRIMARY KEY,kind text NOT NULL,
 CONSTRAINT agreement_template_drafts_kind_check CHECK ((kind = ANY (ARRAY['platform_nda'::text, 'object_nda_clause'::text, 'buyer_fee'::text, 'seller_mandate'::text, 'terms_of_use'::text, 'privacy_notice'::text, 'intermediary_agreement'::text])))
);
INSERT INTO auth.users VALUES ('20000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002');
INSERT INTO public.user_roles VALUES ('20000000-0000-4000-8000-000000000001','admin'),('20000000-0000-4000-8000-000000000002','medewerker');
INSERT INTO public.relaties(id) VALUES ('20000000-0000-4000-8000-000000000003'),('20000000-0000-4000-8000-000000000004'),('20000000-0000-4000-8000-000000000005');
INSERT INTO public.objecten(id,verkoper_relatie_id,eigenaar_relatie_id) VALUES
 ('20000000-0000-4000-8000-000000000006','20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000004'),
 ('20000000-0000-4000-8000-000000000007','20000000-0000-4000-8000-000000000005',NULL);
INSERT INTO bito_portal_private.agreement_template_drafts VALUES
 ('platform_nda_nl','platform_nda'),('object_nda_c01_nl','object_nda_clause'),('buyer_fee_nl','buyer_fee'),('seller_mandate_nl','seller_mandate'),('terms_of_use_nl','terms_of_use'),('privacy_notice_nl','privacy_notice'),('intermediary_agreement_nl','intermediary_agreement');
\ir review-brokerage-role-draft-schema.sql
ALTER TABLE public.objecten ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.relaties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id),not_after timestamptz);
INSERT INTO auth.sessions VALUES
 ('20000000-0000-4000-8000-000000000091','20000000-0000-4000-8000-000000000001',NULL),
 ('20000000-0000-4000-8000-000000000092','20000000-0000-4000-8000-000000000001','2000-01-01T00:00:00Z'),
 ('20000000-0000-4000-8000-000000000093','20000000-0000-4000-8000-000000000002',NULL);
-- Fixture of the exact production boolean session predicate; no actual auth records.
CREATE FUNCTION bito_portal_private.runtime_internal_session_exists(p_user uuid,p_session uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $session$
 select exists(select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user and (s.not_after is null or s.not_after>now()))
$session$;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_internal_session_exists(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
-- Actual non-superuser CREATEROLE session, matching production attributes.
CREATE ROLE bito_fixture_installer NOLOGIN NOSUPERUSER CREATEROLE BYPASSRLS INHERIT NOCREATEDB NOREPLICATION;
ALTER SCHEMA bito_portal_private OWNER TO bito_fixture_installer;
ALTER SCHEMA public OWNER TO bito_fixture_installer;
ALTER TABLE public.objecten OWNER TO bito_fixture_installer;
ALTER TABLE public.relaties OWNER TO bito_fixture_installer;
ALTER TABLE public.user_roles OWNER TO bito_fixture_installer;
ALTER TABLE bito_portal_private.brokerage_role_drafts OWNER TO bito_fixture_installer;
GRANT USAGE ON SCHEMA auth TO bito_fixture_installer;
GRANT SELECT ON auth.sessions TO bito_fixture_installer;
ALTER FUNCTION bito_portal_private.runtime_internal_session_exists(uuid,uuid) OWNER TO bito_fixture_installer;
SET SESSION AUTHORIZATION bito_fixture_installer;
SET LOCAL createrole_self_grant='';
DO $reproduce$
BEGIN
 IF current_user<>session_user OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR NOT rolcreaterole OR NOT rolbypassrls)) THEN RAISE EXCEPTION 'Wrong fixture installer'; END IF;
 BEGIN
  CREATE ROLE bito_fixture_admin_repro NOLOGIN;
  GRANT bito_fixture_admin_repro TO CURRENT_USER WITH ADMIN TRUE, INHERIT FALSE, SET TRUE;
  RAISE EXCEPTION 'Original production error not reproduced';
 EXCEPTION WHEN SQLSTATE '0LP01' THEN
  IF SQLERRM NOT LIKE '%ADMIN option cannot be granted back to your own grantor%' THEN RAISE; END IF;
  RAISE NOTICE 'ORIGINAL_0LP01_REPRODUCED';
 END;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='bito_fixture_admin_repro') THEN RAISE EXCEPTION 'Failed reproduction leaked role'; END IF;
END $reproduce$;
\ir review-brokerage-role-session-nonsuper.sql
RESET SESSION AUTHORIZATION;

DO $acl$
DECLARE role_name text; tbl text;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['bito_role_session_read_exec','bito_role_session_write_exec','bito_role_session_read','bito_role_session_write'] LOOP
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=role_name AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolinherit OR rolcreaterole OR rolcreatedb OR rolreplication))
  THEN RAISE EXCEPTION 'Unsafe role'; END IF;
  FOREACH tbl IN ARRAY ARRAY['public.objecten','public.relaties','public.user_roles'] LOOP
   IF has_table_privilege(role_name,tbl,'INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(role_name,tbl,'INSERT,UPDATE,REFERENCES') THEN RAISE EXCEPTION 'CRM write privilege'; END IF;
  END LOOP;
  IF has_table_privilege(role_name,'bito_portal_private.brokerage_role_drafts','UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(role_name,'bito_portal_private.brokerage_role_drafts','UPDATE') THEN RAISE EXCEPTION 'History mutation privilege'; END IF;
 END LOOP;
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role','bito_portal_brokerage_read','bito_portal_brokerage_write','bito_role_session_read','bito_role_session_write'] LOOP
  IF has_any_column_privilege(role_name,'bito_portal_private.brokerage_role_drafts','SELECT,INSERT,UPDATE,REFERENCES') OR has_table_privilege(role_name,'bito_portal_private.brokerage_role_drafts','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
  THEN RAISE EXCEPTION 'Direct register access'; END IF;
  IF has_function_privilege(role_name,'bito_portal_private.role_transport_session_read(uuid,uuid,uuid)','EXECUTE') IS DISTINCT FROM (role_name='bito_role_session_read')
  OR has_function_privilege(role_name,'bito_portal_private.role_transport_session_append(uuid,uuid,uuid,integer,text,uuid,text)','EXECUTE') IS DISTINCT FROM (role_name='bito_role_session_write')
  THEN RAISE EXCEPTION 'Unexpected transport execute grant'; END IF;
 END LOOP;
END $acl$;
SET LOCAL ROLE bito_role_session_read;
DO $reader$
DECLARE a uuid:='20000000-0000-4000-8000-000000000001'; o uuid:='20000000-0000-4000-8000-000000000006'; s uuid:='20000000-0000-4000-8000-000000000003'; r jsonb;
BEGIN
 r:=bito_portal_private.role_transport_session_read(a,'20000000-0000-4000-8000-000000000091',o);
 BEGIN PERFORM bito_portal_private.role_transport_session_read(a,'20000000-0000-4000-8000-000000000092',o); RAISE EXCEPTION 'Expired session allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.role_transport_session_read(a,'20000000-0000-4000-8000-000000000093',o); RAISE EXCEPTION 'Wrong session allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.role_transport_session_read(a,NULL,o); RAISE EXCEPTION 'Missing session allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF r->>'status'<>'niet_ingesteld' OR (r->>'revision')::int<>0 THEN RAISE EXCEPTION 'Unknown role not preserved'; END IF;
 BEGIN PERFORM bito_portal_private.role_transport_session_append(a,'20000000-0000-4000-8000-000000000091',o,0,'koper',s,'Denied'); RAISE EXCEPTION 'Reader can write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM * FROM bito_portal_private.brokerage_role_drafts; RAISE EXCEPTION 'Direct read allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.role_transport_session_read('20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000093',o); RAISE EXCEPTION 'Nonadmin allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $reader$;
RESET ROLE;
SET LOCAL ROLE bito_role_session_write;
DO $writer$
DECLARE a uuid:='20000000-0000-4000-8000-000000000001'; o uuid:='20000000-0000-4000-8000-000000000006'; s uuid:='20000000-0000-4000-8000-000000000003'; other uuid:='20000000-0000-4000-8000-000000000005'; r jsonb;
BEGIN
 BEGIN PERFORM bito_portal_private.role_transport_session_read(a,'20000000-0000-4000-8000-000000000091',o); RAISE EXCEPTION 'Writer can read through reader'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.objecten SET is_archived=true WHERE id=o; RAISE EXCEPTION 'Writer can mutate CRM'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.role_transport_session_append(a,'20000000-0000-4000-8000-000000000091',o,0,'koper',other,'Wrong seller'); RAISE EXCEPTION 'Wrong seller allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.role_transport_session_append('20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000093',o,0,'koper',s,'Wrong actor'); RAISE EXCEPTION 'Nonadmin allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.role_transport_session_append(a,'20000000-0000-4000-8000-000000000091',o,0,'beide',s,'Wrong role'); RAISE EXCEPTION 'Double role allowed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM bito_portal_private.role_transport_session_append(a,'20000000-0000-4000-8000-000000000092',o,0,'koper',s,'Expired'); RAISE EXCEPTION 'Expired session allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.role_transport_session_append(a,'20000000-0000-4000-8000-000000000093',o,0,'koper',s,'Wrong session'); RAISE EXCEPTION 'Wrong session allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.role_transport_session_append(a,NULL,o,0,'koper',s,'Missing session'); RAISE EXCEPTION 'Missing session allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 r:=bito_portal_private.role_transport_session_append(a,'20000000-0000-4000-8000-000000000091',o,0,'koper',s,'Kosteloze publicatie');
 IF r->>'status'<>'concept' OR (r->>'revision')::int<>1 OR r->>'proposedSide'<>'koper' THEN RAISE EXCEPTION 'Incorrect role concept'; END IF;
 BEGIN PERFORM bito_portal_private.role_transport_session_append(a,'20000000-0000-4000-8000-000000000091',o,0,'verkoper',s,'Stale revision'); RAISE EXCEPTION 'Stale accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 r:=bito_portal_private.role_transport_session_append(a,'20000000-0000-4000-8000-000000000091',o,1,'verkoper',s,'Gewijzigde voorkeur');
 IF (r->>'revision')::int<>2 OR r->>'status'<>'concept' THEN RAISE EXCEPTION 'Revision failed'; END IF;
END $writer$;
RESET ROLE;
SET LOCAL ROLE bito_role_session_read;
DO $verify$
DECLARE r jsonb;
BEGIN
 r:=bito_portal_private.role_transport_session_read('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000091','20000000-0000-4000-8000-000000000006');
 IF (r->>'revision')::int<>2 OR r->>'proposedSide'<>'verkoper' OR r->>'status'<>'concept' THEN RAISE EXCEPTION 'Readback incorrect'; END IF;
END $verify$;
RESET ROLE;
DELETE FROM auth.sessions WHERE id='20000000-0000-4000-8000-000000000091';
SET LOCAL ROLE bito_role_session_write;
DO $revoked$
BEGIN
 BEGIN PERFORM bito_portal_private.role_transport_session_append('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000091','20000000-0000-4000-8000-000000000006',2,'koper','20000000-0000-4000-8000-000000000003','Revoked'); RAISE EXCEPTION 'Revoked session allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $revoked$;
RESET ROLE;
DO $history$ BEGIN
 IF (SELECT count(*) FROM bito_portal_private.brokerage_role_drafts)<>2 OR NOT EXISTS(SELECT 1 FROM bito_portal_private.brokerage_role_drafts WHERE revision=1 AND proposed_side='koper')
 OR (SELECT count(*) FROM public.objecten WHERE NOT is_archived)<>2 THEN RAISE EXCEPTION 'History or CRM changed'; END IF;
END $history$;
ROLLBACK;
DO $post$ BEGIN
 IF to_regnamespace('bito_portal_private') IS NOT NULL OR EXISTS(SELECT 1 FROM pg_roles WHERE (rolname LIKE 'bito_role_session_%' OR rolname LIKE 'bito_fixture_%')) THEN RAISE EXCEPTION 'Rollback incomplete'; END IF;
END $post$;
SELECT 'ROLE_SESSION_NONSUPER_DISPOSABLE_PASS' AS result;
