\set ON_ERROR_STOP on
BEGIN;
DO $guard$ BEGIN IF current_database()<>'pilot_document_review' THEN RAISE EXCEPTION 'Disposable document fixture required';END IF;END $guard$;
CREATE SCHEMA bito_portal_private;
CREATE SCHEMA auth;
CREATE TYPE public.app_role AS ENUM ('admin','medewerker');
CREATE TABLE public.user_roles(user_id uuid,role public.app_role);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz);
INSERT INTO public.user_roles VALUES('20000000-0000-4000-8000-000000000001','admin'),('20000000-0000-4000-8000-000000000003','medewerker');
INSERT INTO auth.sessions VALUES('20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001',now()+interval '1 hour'),('20000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000001',now()-interval '1 hour');
CREATE FUNCTION public.has_role(p_actor uuid,p_role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_actor AND role=p_role)$$;
CREATE FUNCTION bito_portal_private.runtime_internal_session_exists(p_user uuid,p_session uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT EXISTS(SELECT 1 FROM auth.sessions s WHERE s.id=p_session AND s.user_id=p_user AND (s.not_after IS NULL OR s.not_after>now()))$$;
CREATE FUNCTION bito_portal_private.review_typed_source_gate() RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$BEGIN IF current_setting('transaction_isolation')<>'read committed' OR NOT pg_try_advisory_xact_lock(739128,78231) THEN RAISE EXCEPTION 'typed_sources_busy';END IF;END$$;
CREATE TABLE bito_portal_private.operator_profile_revisions(revision integer PRIMARY KEY);
INSERT INTO bito_portal_private.operator_profile_revisions VALUES(1);
CREATE TABLE bito_portal_private.agreement_template_drafts(template_key text PRIMARY KEY,kind text,language text,title text,body text,revision integer DEFAULT 1,edited_by uuid,edited_at timestamptz);
CREATE TABLE bito_portal_private.agreement_template_reviews(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),template_key text,revision integer,kind text,language text,title text,body text,reviewer text,review_reference text,recorded_by uuid,recorded_at timestamptz DEFAULT now(),UNIQUE(template_key,revision));
CREATE TABLE bito_portal_private.agreement_template_versions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),template_key text,version_no integer,review_id uuid,draft_revision integer,kind text,language text,title text,body text,body_hash text,approved_by uuid,approved_at timestamptz DEFAULT now(),UNIQUE(template_key,version_no),UNIQUE(template_key,draft_revision));
CREATE TABLE bito_portal_private.agreement_document_releases(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),template_key text,official_version integer,snapshot_id uuid UNIQUE,released_by uuid,released_at timestamptz DEFAULT now(),UNIQUE(template_key,official_version));
INSERT INTO bito_portal_private.agreement_template_drafts(template_key,kind,language,title,body,revision) VALUES
 ('platform_nda_nl','platform_nda','nl','Fictieve NDA','Fictieve volledig ingevulde NDA.',2),
 ('privacy_notice_nl','privacy_notice','nl','Fictieve privacy','Fictief privacyconcept [termijn].',1);
\ir review-typed-pilot-document-session.sql
CREATE ROLE pilot_doc_executor NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
CREATE ROLE pilot_doc_caller NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
GRANT USAGE ON SCHEMA public,bito_portal_private TO pilot_doc_executor;
GRANT USAGE ON SCHEMA bito_portal_private TO pilot_doc_caller;
GRANT SELECT(user_id,role) ON public.user_roles TO pilot_doc_executor;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_internal_session_exists(uuid,uuid),bito_portal_private.review_typed_source_gate() TO pilot_doc_executor;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_internal_session_exists(uuid,uuid) FROM PUBLIC;
ALTER TABLE bito_portal_private.operator_profile_revisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixture_read ON bito_portal_private.operator_profile_revisions FOR SELECT TO pilot_doc_executor USING(true);
GRANT SELECT ON bito_portal_private.operator_profile_revisions TO pilot_doc_executor;
ALTER TABLE bito_portal_private.agreement_template_drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixture_read ON bito_portal_private.agreement_template_drafts FOR SELECT TO pilot_doc_executor USING(true);
GRANT SELECT ON bito_portal_private.agreement_template_drafts TO pilot_doc_executor;
ALTER TABLE bito_portal_private.agreement_template_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixture_read ON bito_portal_private.agreement_template_reviews FOR SELECT TO pilot_doc_executor USING(true);
GRANT SELECT ON bito_portal_private.agreement_template_reviews TO pilot_doc_executor;
ALTER TABLE bito_portal_private.agreement_template_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixture_read ON bito_portal_private.agreement_template_versions FOR SELECT TO pilot_doc_executor USING(true);
GRANT SELECT ON bito_portal_private.agreement_template_versions TO pilot_doc_executor;
ALTER TABLE bito_portal_private.agreement_document_releases ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixture_read ON bito_portal_private.agreement_document_releases FOR SELECT TO pilot_doc_executor USING(true);
GRANT SELECT ON bito_portal_private.agreement_document_releases TO pilot_doc_executor;
CREATE POLICY fixture_insert ON bito_portal_private.agreement_template_reviews FOR INSERT TO pilot_doc_executor WITH CHECK(true);
GRANT INSERT ON bito_portal_private.agreement_template_reviews TO pilot_doc_executor;
CREATE POLICY fixture_insert ON bito_portal_private.agreement_template_versions FOR INSERT TO pilot_doc_executor WITH CHECK(true);
GRANT INSERT ON bito_portal_private.agreement_template_versions TO pilot_doc_executor;
CREATE POLICY fixture_insert ON bito_portal_private.agreement_document_releases FOR INSERT TO pilot_doc_executor WITH CHECK(true);
GRANT INSERT ON bito_portal_private.agreement_document_releases TO pilot_doc_executor;
GRANT CREATE ON SCHEMA bito_portal_private TO pilot_doc_executor;
ALTER FUNCTION bito_portal_private.review_pilot_template_impl(uuid,jsonb) OWNER TO pilot_doc_executor;
ALTER FUNCTION bito_portal_private.review_pilot_release_impl(uuid,text,integer,uuid,uuid) OWNER TO pilot_doc_executor;
ALTER FUNCTION bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb) OWNER TO pilot_doc_executor;
REVOKE CREATE ON SCHEMA bito_portal_private FROM pilot_doc_executor;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb) TO pilot_doc_caller;
DO $acl$ BEGIN
 IF has_table_privilege('pilot_doc_caller','bito_portal_private.agreement_template_reviews','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege('pilot_doc_caller','bito_portal_private.review_pilot_template_impl(uuid,jsonb)','EXECUTE') OR has_function_privilege('pilot_doc_caller','bito_portal_private.review_pilot_release_impl(uuid,text,integer,uuid,uuid)','EXECUTE') OR has_table_privilege('pilot_doc_executor','auth.sessions','SELECT') OR has_table_privilege('pilot_doc_executor','bito_portal_private.agreement_template_drafts','UPDATE') THEN RAISE EXCEPTION 'Unexpected permission';END IF;
END $acl$;
SET LOCAL ROLE pilot_doc_caller;
DO $deny$ DECLARE cmd jsonb:=jsonb_build_object('actie','beoordeling_registreren','key','platform_nda_nl','expectedRevision',2,'reviewer','Fictief','reviewReference','Fictieve beoordeling');BEGIN
 BEGIN PERFORM bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001',NULL,cmd);RAISE EXCEPTION 'Missing session accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'pilot_document_session_denied' THEN RAISE;END IF;END;
 BEGIN PERFORM bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000004',cmd);RAISE EXCEPTION 'Expired session accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'pilot_document_session_denied' THEN RAISE;END IF;END;
 BEGIN PERFORM bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000002',cmd);RAISE EXCEPTION 'Other actor accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'pilot_document_session_denied' THEN RAISE;END IF;END;
 BEGIN PERFORM bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',cmd||jsonb_build_object('key','privacy_notice_nl'));RAISE EXCEPTION 'Privacy accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'pilot_document_scope_denied' THEN RAISE;END IF;END;
 BEGIN PERFORM bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',cmd);RAISE EXCEPTION 'Unpinned fictional body accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'pilot_document_content_not_ready' THEN RAISE;END IF;END;
END $deny$;
RESET ROLE;
-- ONLY IN DISPOSABLE FIXTURE: replace one real production fingerprint with
-- synthetic body fingerprint, to exercise positive commands without storing
-- a real legal document in the repository. No production source altered.
DO $fixture$ DECLARE def text; new_hash text;BEGIN
 SELECT pg_get_functiondef('bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb)'::regprocedure) INTO def;
 SELECT encode(sha256(convert_to(body,'UTF8')),'hex') INTO new_hash FROM bito_portal_private.agreement_template_drafts WHERE template_key='platform_nda_nl';
 IF strpos(def,'87f951a88fc2d2b67370cd8e318d75f96c4ea0f4b2501edb1b9114e697905083')=0 THEN RAISE EXCEPTION 'Missing original hash';END IF;
 EXECUTE replace(def,'87f951a88fc2d2b67370cd8e318d75f96c4ea0f4b2501edb1b9114e697905083',new_hash);
END $fixture$;
SET LOCAL ROLE pilot_doc_caller;
DO $journey$ DECLARE cmd jsonb:=jsonb_build_object('actie','beoordeling_registreren','key','platform_nda_nl','expectedRevision',2,'reviewer','Fictief','reviewReference','Fictieve beoordeling'); w jsonb; snap uuid; rel uuid;BEGIN
 BEGIN PERFORM bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',jsonb_build_object('actie','goedkeuren','key','platform_nda_nl','expectedRevision',2));RAISE EXCEPTION 'Approval without review';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'template_review_required' THEN RAISE;END IF;END;
 w:=bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',cmd);
 IF w->>'beoordeeld'<>'true' OR w->'laatsteVersie' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'Review result wrong';END IF;
 w:=bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',jsonb_build_object('actie','goedkeuren','key','platform_nda_nl','expectedRevision',2));
 snap:=(w->'laatsteVersie'->>'id')::uuid;IF snap IS NULL THEN RAISE EXCEPTION 'Missing snapshot';END IF;
 cmd:=jsonb_build_object('actie','vrijgeven','key','platform_nda_nl','expectedRevision',2,'snapshotId',snap,'expectedReleaseId',NULL,'bevestigd',true);
 w:=bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',cmd);
 rel:=(w->>'id')::uuid;IF rel IS NULL OR w->>'versie'<>'1' THEN RAISE EXCEPTION 'Release failed';END IF;
 w:=bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',cmd);IF (w->>'id')::uuid IS DISTINCT FROM rel THEN RAISE EXCEPTION 'Replay changed release';END IF;
 BEGIN PERFORM bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',cmd||jsonb_build_object('expectedRevision',1));RAISE EXCEPTION 'Stale revision accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'template_revision_conflict' THEN RAISE;END IF;END;
END $journey$;
RESET ROLE;
DO $rows$ BEGIN IF (SELECT count(*) FROM bito_portal_private.agreement_template_reviews)<>1 OR (SELECT count(*) FROM bito_portal_private.agreement_template_versions)<>1 OR (SELECT count(*) FROM bito_portal_private.agreement_document_releases)<>1 THEN RAISE EXCEPTION 'Duplicate or missing evidence rows';END IF;END $rows$;
UPDATE bito_portal_private.agreement_template_drafts SET body='Gewijzigde tekst' WHERE template_key='platform_nda_nl';
SET LOCAL ROLE pilot_doc_caller;
DO $stale$ BEGIN
 BEGIN PERFORM bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',jsonb_build_object('actie','goedkeuren','key','platform_nda_nl','expectedRevision',2));RAISE EXCEPTION 'Modified body approved';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'pilot_document_content_not_ready' THEN RAISE;END IF;END;
END $stale$;
RESET ROLE;
-- Existing four-document lifecycle above remains intact. Extend only the review
-- function in the disposable fixture, preserving roles and recorded NDA evidence.
CREATE TEMP TABLE privacy_fixture_prior AS SELECT * FROM bito_portal_private.agreement_document_releases;
\ir review-typed-privacy-document-session.sql
SET LOCAL ROLE pilot_doc_caller;
DO $privacy_deny$ BEGIN
 BEGIN PERFORM bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',jsonb_build_object('actie','beoordeling_registreren','key','privacy_notice_nl','expectedRevision',1,'reviewer','Fictief','reviewReference','Fictief'));
 RAISE EXCEPTION 'Unready privacy accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'pilot_document_content_not_ready' THEN RAISE;END IF;END;
END $privacy_deny$;
RESET ROLE;
-- Positive exercise with fictional data, not a human approval or production text.
UPDATE bito_portal_private.agreement_template_drafts SET body='Fictieve volledig ingevulde privacyverklaring.',revision=2 WHERE template_key='privacy_notice_nl';
DO $pin$ DECLARE def text; new_hash text;BEGIN
 SELECT pg_get_functiondef('bito_portal_private.review_pilot_document_session(uuid,uuid,jsonb)'::regprocedure) INTO def;
 SELECT encode(sha256(convert_to(body,'UTF8')),'hex') INTO new_hash FROM bito_portal_private.agreement_template_drafts WHERE template_key='privacy_notice_nl';
 IF strpos(def,'a47b585970563de8788db75108d712dd0fb6cb5f97fd44ebb4d30ddd7244c972')=0 THEN RAISE EXCEPTION 'Missing privacy pin';END IF;
 EXECUTE replace(def,'a47b585970563de8788db75108d712dd0fb6cb5f97fd44ebb4d30ddd7244c972',new_hash);
END $pin$;
SET LOCAL ROLE pilot_doc_caller;
DO $privacy_journey$ DECLARE cmd jsonb:=jsonb_build_object('actie','beoordeling_registreren','key','privacy_notice_nl','expectedRevision',2,'reviewer','Fictief','reviewReference','Fictieve beoordeling'); w jsonb; snap uuid; rel uuid;BEGIN
 BEGIN PERFORM bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',jsonb_build_object('actie','goedkeuren','key','privacy_notice_nl','expectedRevision',2)); RAISE EXCEPTION 'Privacy approval without review';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'template_review_required' THEN RAISE;END IF;END;
 w:=bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',cmd);
 IF w->>'beoordeeld'<>'true' THEN RAISE EXCEPTION 'Privacy review failed';END IF;
 w:=bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',jsonb_build_object('actie','goedkeuren','key','privacy_notice_nl','expectedRevision',2));
 snap:=(w->'laatsteVersie'->>'id')::uuid;IF snap IS NULL THEN RAISE EXCEPTION 'Privacy snapshot missing';END IF;
 cmd:=jsonb_build_object('actie','vrijgeven','key','privacy_notice_nl','expectedRevision',2,'snapshotId',snap,'expectedReleaseId',NULL,'bevestigd',true);
 w:=bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',cmd);
 rel:=(w->>'id')::uuid;IF rel IS NULL OR w->>'versie'<>'1' THEN RAISE EXCEPTION 'Privacy release failed';END IF;
 w:=bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',cmd);IF (w->>'id')::uuid IS DISTINCT FROM rel THEN RAISE EXCEPTION 'Privacy replay mismatch';END IF;
 BEGIN PERFORM bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',cmd||jsonb_build_object('expectedRevision',1));RAISE EXCEPTION 'Privacy stale revision accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'template_revision_conflict' THEN RAISE;END IF;END;
END $privacy_journey$;
RESET ROLE;
DO $privacy_rows$ BEGIN
 IF (SELECT count(*) FROM bito_portal_private.agreement_template_reviews)<>2 OR (SELECT count(*) FROM bito_portal_private.agreement_template_versions)<>2 OR (SELECT count(*) FROM bito_portal_private.agreement_document_releases)<>2
 OR EXISTS(SELECT * FROM privacy_fixture_prior EXCEPT SELECT * FROM bito_portal_private.agreement_document_releases)
 OR has_function_privilege('pilot_doc_caller','bito_portal_private.review_pilot_template_impl(uuid,jsonb)','EXECUTE') OR has_function_privilege('pilot_doc_caller','bito_portal_private.review_pilot_release_impl(uuid,text,integer,uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Privacy evidence or ACL mismatch';END IF;
END $privacy_rows$;
UPDATE bito_portal_private.agreement_template_drafts SET body='Gewijzigde privacytekst' WHERE template_key='privacy_notice_nl';
SET LOCAL ROLE pilot_doc_caller;
DO $privacy_stale$ BEGIN
 BEGIN PERFORM bito_portal_private.review_pilot_document_session('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',jsonb_build_object('actie','goedkeuren','key','privacy_notice_nl','expectedRevision',2));RAISE EXCEPTION 'Modified privacy text approved';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'pilot_document_content_not_ready' THEN RAISE;END IF;END;
END $privacy_stale$;
RESET ROLE;

ROLLBACK;
\echo 'PASS: privacy candidate and  scoped document session, review-before-approval, exact version release, replay and changed text denial'
