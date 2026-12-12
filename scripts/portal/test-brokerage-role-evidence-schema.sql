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

-- Minimal released-document fixtures mirror exact production keys and hash rules.
CREATE TABLE bito_portal_private.agreement_template_versions(id uuid PRIMARY KEY,template_key text NOT NULL,kind text NOT NULL,body text NOT NULL,body_hash text NOT NULL CHECK(body_hash=encode(sha256(convert_to(body,'UTF8')),'hex')));
CREATE TABLE bito_portal_private.agreement_document_releases(id uuid PRIMARY KEY,template_key text NOT NULL,snapshot_id uuid UNIQUE NOT NULL REFERENCES bito_portal_private.agreement_template_versions(id),released_at timestamptz NOT NULL);
INSERT INTO bito_portal_private.agreement_template_versions
SELECT ('20000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,k,k,'Fictief '||k,encode(sha256(convert_to('Fictief '||k,'UTF8')),'hex')
FROM (VALUES(101,'seller_mandate'),(102,'seller_engagement'),(103,'seller_fee'),(104,'buyer_fee')) f(n,k);
INSERT INTO bito_portal_private.agreement_document_releases SELECT ('20000000-0000-4000-8000-'||lpad((n+10)::text,12,'0'))::uuid,v.template_key,v.id,clock_timestamp()-interval '2 days' FROM (VALUES(101),(102),(103),(104)) f(n) JOIN bito_portal_private.agreement_template_versions v ON v.id=('20000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid;
ALTER TABLE bito_portal_private.agreement_template_versions OWNER TO bito_fixture_installer;
ALTER TABLE bito_portal_private.agreement_document_releases OWNER TO bito_fixture_installer;
GRANT REFERENCES ON auth.users TO bito_fixture_installer;
SET LOCAL ROLE bito_role_session_write;
SELECT bito_portal_private.role_transport_session_append('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000091','20000000-0000-4000-8000-000000000006',0,'verkoper','20000000-0000-4000-8000-000000000003','Fictieve verkopersopdracht');
SELECT bito_portal_private.role_transport_session_append('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000091','20000000-0000-4000-8000-000000000007',0,'koper','20000000-0000-4000-8000-000000000005','Fictieve kosteloze publicatie');
RESET ROLE;
SET SESSION AUTHORIZATION bito_fixture_installer;
-- Ensure default grants cannot leak into new closed storage.
ALTER DEFAULT PRIVILEGES IN SCHEMA bito_portal_private GRANT SELECT,INSERT ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA bito_portal_private GRANT EXECUTE ON FUNCTIONS TO authenticated;
\ir review-brokerage-role-evidence-schema.sql
DO $tests$
DECLARE a uuid:='20000000-0000-4000-8000-000000000001'; staff uuid:='20000000-0000-4000-8000-000000000002'; seller uuid:='20000000-0000-4000-8000-000000000003'; buyer uuid:='20000000-0000-4000-8000-000000000004'; o uuid:='20000000-0000-4000-8000-000000000006'; ob uuid:='20000000-0000-4000-8000-000000000007'; bs uuid:='20000000-0000-4000-8000-000000000005'; e uuid:='20000000-0000-4000-8000-000000000201'; e2 uuid:='20000000-0000-4000-8000-000000000202'; e3 uuid:='20000000-0000-4000-8000-000000000203'; e4 uuid:='20000000-0000-4000-8000-000000000204'; artifact uuid:='20000000-0000-4000-8000-000000000301'; release uuid:='20000000-0000-4000-8000-000000000111'; snap uuid:='20000000-0000-4000-8000-000000000101'; h text; r record; t text; v timestamptz:=clock_timestamp()-interval '1 day';
BEGIN
 SELECT body_hash INTO h FROM bito_portal_private.agreement_template_versions WHERE id=snap;
 INSERT INTO bito_portal_private.brokerage_role_evidence(id,object_id,role_revision,party_id,kind,release_id,snapshot_id,body_hash,artifact_id,artifact_hash,agreed_at,registered_by)
 VALUES(e,o,1,seller,'publication_permission',release,snap,h,artifact,repeat('a',64),v,a);
 -- Wrong actor, role/party, document/hash, foreign scope, future chronology.
 FOR r IN SELECT * FROM (VALUES
 (o,1,seller,'publication_permission',release,snap,h,staff),
 (o,1,buyer,'publication_permission',release,snap,h,a),
 (o,2,seller,'publication_permission',release,snap,h,a),
 (o,1,seller,'seller_fee',release,snap,h,a),
 (o,1,seller,'publication_permission',release,snap,repeat('b',64),a),
 (o,1,seller,'publication_permission',release,'20000000-0000-4000-8000-000000000102'::uuid,h,a),
 (ob,1,seller,'publication_permission',release,snap,h,a),
 (o,1,buyer,'buyer_engagement',release,snap,h,a)
 ) x(oid,revision,party,kind,rid,sid,bhash,actor) LOOP
  BEGIN
   INSERT INTO bito_portal_private.brokerage_role_evidence(id,object_id,role_revision,party_id,kind,release_id,snapshot_id,body_hash,artifact_id,artifact_hash,agreed_at,registered_by) VALUES(e2,r.oid,r.revision,r.party,r.kind,r.rid,r.sid,r.bhash,artifact,repeat('a',64),v,r.actor);
   RAISE EXCEPTION 'Invalid evidence accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 BEGIN
  INSERT INTO bito_portal_private.brokerage_role_evidence(id,object_id,role_revision,party_id,kind,release_id,snapshot_id,body_hash,artifact_id,artifact_hash,agreed_at,registered_by) VALUES(e2,o,1,seller,'publication_permission',release,snap,h,artifact,repeat('a',64),clock_timestamp()+interval '1 day',a);
  RAISE EXCEPTION 'Future agreement accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO bito_portal_private.brokerage_role_evidence_reviews(evidence_id,decision,review_note,reviewed_by) VALUES(e,'verified','Fictieve beoordeling',a);
 BEGIN INSERT INTO bito_portal_private.brokerage_role_evidence_reviews(evidence_id,decision,review_note,reviewed_by) VALUES(e,'rejected','Duplicate',a); RAISE EXCEPTION 'Review overwritten'; EXCEPTION WHEN unique_violation THEN NULL; END;
 INSERT INTO bito_portal_private.brokerage_role_evidence_withdrawals(evidence_id,reason,withdrawn_by) VALUES(e,'Fictieve intrekking',a);
 INSERT INTO bito_portal_private.brokerage_role_evidence(id,object_id,role_revision,party_id,kind,release_id,snapshot_id,body_hash,artifact_id,artifact_hash,agreed_at,expires_at,registered_by) VALUES(e2,o,1,seller,'seller_choice',release,snap,h,artifact,repeat('b',64),v,v+interval '1 hour',a);
 BEGIN INSERT INTO bito_portal_private.brokerage_role_evidence_reviews(evidence_id,decision,review_note,reviewed_by) VALUES(e2,'verified','Expired',a); RAISE EXCEPTION 'Expired verified'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO bito_portal_private.brokerage_role_evidence_withdrawals(evidence_id,reason,withdrawn_by) VALUES(e2,'Withdrawn before review',a);
 BEGIN INSERT INTO bito_portal_private.brokerage_role_evidence_reviews(evidence_id,decision,review_note,reviewed_by) VALUES(e2,'rejected','Already withdrawn',a); RAISE EXCEPTION 'Withdrawn reviewed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- buyer side can hold buyer-specific evidence, never its seller's fee.
 SELECT body_hash INTO h FROM bito_portal_private.agreement_template_versions WHERE kind='buyer_fee';
 INSERT INTO bito_portal_private.brokerage_role_evidence(id,object_id,role_revision,party_id,kind,release_id,snapshot_id,body_hash,artifact_id,artifact_hash,agreed_at,registered_by)
 VALUES(e3,ob,1,buyer,'buyer_fee','20000000-0000-4000-8000-000000000114','20000000-0000-4000-8000-000000000104',h,artifact,repeat('c',64),v,a);
 BEGIN
  INSERT INTO bito_portal_private.brokerage_role_evidence(id,object_id,role_revision,party_id,kind,release_id,snapshot_id,body_hash,artifact_id,artifact_hash,agreed_at,registered_by)
  VALUES(e4,ob,1,bs,'buyer_fee','20000000-0000-4000-8000-000000000114','20000000-0000-4000-8000-000000000104',h,artifact,repeat('c',64),v,a);
  RAISE EXCEPTION 'Seller treated as buyer';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO bito_portal_private.brokerage_role_conflict_reviews(id,object_id,role_revision,seller_id,side,obligation_inventory,obligation_fingerprint,review_note,reviewed_by)
 VALUES(e,o,1,seller,'verkoper','[]',encode(sha256(convert_to('[]','UTF8')),'hex'),'Fictieve broninventaris',a);
 BEGIN INSERT INTO bito_portal_private.brokerage_role_conflict_reviews(id,object_id,role_revision,seller_id,side,obligation_inventory,obligation_fingerprint,review_note,reviewed_by)
 VALUES(e2,o,1,seller,'verkoper','[]',repeat('0',64),'Wrong hash',a); RAISE EXCEPTION 'Wrong fingerprint accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 FOREACH t IN ARRAY ARRAY['brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_role_conflict_reviews'] LOOP
  BEGIN EXECUTE format('DELETE FROM bito_portal_private.%I',t); RAISE EXCEPTION 'History deletion allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN EXECUTE format('TRUNCATE bito_portal_private.%I CASCADE',t); RAISE EXCEPTION 'History truncation allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 BEGIN UPDATE bito_portal_private.brokerage_role_evidence SET body_hash=repeat('0',64) WHERE id=e; RAISE EXCEPTION 'History edit allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT count(*) FROM bito_portal_private.brokerage_role_evidence)<>3 OR (SELECT count(*) FROM bito_portal_private.brokerage_role_evidence_reviews)<>1 OR (SELECT count(*) FROM bito_portal_private.brokerage_role_evidence_withdrawals)<>2 OR (SELECT count(*) FROM bito_portal_private.brokerage_role_conflict_reviews)<>1 THEN RAISE EXCEPTION 'Evidence history mismatch'; END IF;
END $tests$;
RESET SESSION AUTHORIZATION;
DO $acl$
DECLARE role_name text; t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_role_conflict_reviews'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('bito_portal_private.'||t) AND relrowsecurity AND relforcerowsecurity AND pg_get_userbyid(relowner)='bito_fixture_installer')
  OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='bito_portal_private' AND tablename=t) THEN RAISE EXCEPTION 'Unexpected evidence RLS'; END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role','bito_portal_brokerage_read','bito_portal_brokerage_write','bito_role_session_read_exec','bito_role_session_write_exec','bito_role_session_read','bito_role_session_write'] LOOP
   IF has_table_privilege(role_name,'bito_portal_private.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(role_name,'bito_portal_private.'||t,'SELECT,INSERT,UPDATE,REFERENCES')
   OR has_function_privilege(role_name,'bito_portal_private.review_role_evidence_guard()','EXECUTE')
   THEN RAISE EXCEPTION 'Evidence permissions leaked to %',role_name; END IF;
  END LOOP;
 END LOOP;
END $acl$;
ROLLBACK;
DO $post$ BEGIN
 IF to_regnamespace('bito_portal_private') IS NOT NULL OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname LIKE 'bito_role_session_%' OR rolname LIKE 'bito_fixture_%') THEN RAISE EXCEPTION 'Rollback incomplete'; END IF;
END $post$;
SELECT 'ROLE_EVIDENCE_CLOSED_SCHEMA_DISPOSABLE_PASS' AS result;
