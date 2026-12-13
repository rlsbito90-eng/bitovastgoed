-- DISPOSABLE integration only. Actual captured outer command bodies,
-- real typed config/pin/receipt/status/bid functions. Existing role, auth,
-- mandate/eligibility and presentation metadata have synthetic fixture inputs.
DO $guard$ BEGIN
 IF current_database()<>'typed_render_review' OR current_user<>session_user
 OR to_regclass('bito_portal_private.fixture_role_refs') IS NULL THEN RAISE EXCEPTION 'Disposable outer command fixture required';END IF;
END $guard$;
CREATE TABLE public.objecten(id uuid PRIMARY KEY);
INSERT INTO public.objecten VALUES('20000000-0000-4000-8000-000000000702');
ALTER TABLE public.relaties ADD COLUMN bedrijfsnaam text;
UPDATE public.relaties SET bedrijfsnaam='Fictieve relatie';
CREATE TABLE public.relatie_contactpersonen(id uuid PRIMARY KEY,relatie_id uuid,email text);
INSERT INTO public.relatie_contactpersonen VALUES('20000000-0000-4000-8000-000000000711','20000000-0000-4000-8000-000000000710','fixture@example.invalid');
ALTER TABLE bito_portal_private.publication_drafts ADD COLUMN voorwaarden jsonb;
CREATE TABLE bito_portal_private.prepared_media(id uuid PRIMARY KEY,bron text,bron_id uuid);
CREATE TABLE bito_portal_private.media_drafts(publication_id uuid,asset_id uuid,media_type text,titel text,hoofdfoto boolean,position integer);
CREATE TABLE bito_portal_private.brochure_jobs(publication_id uuid,revision integer,status text);
-- Only response metadata, not permission decisions, is stubbed here.
CREATE FUNCTION bito_portal_private.exclusive_mandate_status(uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT '{}'::jsonb$$;
CREATE FUNCTION bito_portal_private.runtime_mandate_renewal_list(uuid,uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT '[]'::jsonb$$;
CREATE FUNCTION bito_portal_private.exclusive_mandate_parties(uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT '[]'::jsonb$$;
CREATE FUNCTION bito_portal_private.runtime_v1_live_access(text,text,text) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT bito_portal_private.runtime_live_access($1,$2,$3)$$;
\ir review-typed-runtime-wrappers.sql
-- Action caller exercises the real write route with column-limited CRM
-- privileges; no underlying legal proof or raw command access.
CREATE ROLE typed_review_action_executor NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE typed_review_action_caller NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
GRANT USAGE ON SCHEMA public,bito_portal_private TO typed_review_action_executor;
GRANT USAGE ON SCHEMA bito_portal_private TO typed_review_action_caller;
ALTER TABLE bito_portal_private.accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY outer_action_read ON bito_portal_private.accounts FOR SELECT TO typed_review_action_executor USING(true);
GRANT SELECT ON bito_portal_private.accounts TO typed_review_action_executor;
ALTER TABLE bito_portal_private.publications ENABLE ROW LEVEL SECURITY;
CREATE POLICY outer_action_read ON bito_portal_private.publications FOR SELECT TO typed_review_action_executor USING(true);
GRANT SELECT ON bito_portal_private.publications TO typed_review_action_executor;
ALTER TABLE bito_portal_private.publication_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY outer_action_read ON bito_portal_private.publication_versions FOR SELECT TO typed_review_action_executor USING(true);
GRANT SELECT ON bito_portal_private.publication_versions TO typed_review_action_executor;
ALTER TABLE bito_portal_private.terms_release_pins ENABLE ROW LEVEL SECURITY;
CREATE POLICY outer_action_read ON bito_portal_private.terms_release_pins FOR SELECT TO typed_review_action_executor USING(true);
GRANT SELECT ON bito_portal_private.terms_release_pins TO typed_review_action_executor;
ALTER TABLE bito_portal_private.terms_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY outer_action_read ON bito_portal_private.terms_versions FOR SELECT TO typed_review_action_executor USING(true);
GRANT SELECT ON bito_portal_private.terms_versions TO typed_review_action_executor;
ALTER TABLE bito_portal_private.terms_evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY outer_action_read ON bito_portal_private.terms_evidence FOR SELECT TO typed_review_action_executor USING(true);
GRANT SELECT ON bito_portal_private.terms_evidence TO typed_review_action_executor;
ALTER TABLE bito_portal_private.terms_version_withdrawals ENABLE ROW LEVEL SECURITY;
CREATE POLICY outer_action_read ON bito_portal_private.terms_version_withdrawals FOR SELECT TO typed_review_action_executor USING(true);
GRANT SELECT ON bito_portal_private.terms_version_withdrawals TO typed_review_action_executor;
ALTER TABLE bito_portal_private.terms_evidence_withdrawals ENABLE ROW LEVEL SECURITY;
CREATE POLICY outer_action_read ON bito_portal_private.terms_evidence_withdrawals FOR SELECT TO typed_review_action_executor USING(true);
GRANT SELECT ON bito_portal_private.terms_evidence_withdrawals TO typed_review_action_executor;
ALTER TABLE bito_portal_private.bid_receipts ENABLE ROW LEVEL SECURITY;
CREATE POLICY outer_action_read ON bito_portal_private.bid_receipts FOR SELECT TO typed_review_action_executor USING(true);
GRANT SELECT ON bito_portal_private.bid_receipts TO typed_review_action_executor;
ALTER TABLE bito_portal_private.interest_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY outer_action_read ON bito_portal_private.interest_events FOR SELECT TO typed_review_action_executor USING(true);
GRANT SELECT ON bito_portal_private.interest_events TO typed_review_action_executor;
GRANT INSERT(request_id,publication_id,revision,account_id,relation_id,contact_id,bid_id,submitted_payload) ON bito_portal_private.bid_receipts TO typed_review_action_executor;
GRANT INSERT(publication_id,revision,account_id,relation_id,contact_id,candidate_id,outcome,kind,bid_request_id) ON bito_portal_private.interest_events TO typed_review_action_executor;
CREATE POLICY outer_action_insert ON bito_portal_private.bid_receipts FOR INSERT TO typed_review_action_executor WITH CHECK(true);
CREATE POLICY outer_action_insert ON bito_portal_private.interest_events FOR INSERT TO typed_review_action_executor WITH CHECK(true);
GRANT SELECT(id,soft_deleted_at) ON public.relaties TO typed_review_action_executor;
CREATE POLICY outer_action_relation ON public.relaties FOR SELECT TO typed_review_action_executor USING(true);
ALTER TABLE public.object_pipeline ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.biedingen ENABLE ROW LEVEL SECURITY;
GRANT SELECT(id,object_id,relatie_id,pipeline_fase,interesse_niveau),INSERT(object_id,relatie_id,pipeline_fase,interesse_niveau),UPDATE(pipeline_fase,interesse_niveau,updated_at) ON public.object_pipeline TO typed_review_action_executor;
GRANT SELECT(id),INSERT(object_id,relatie_id,object_pipeline_id,bedrag,currency,bieddatum,geldig_tot,status,offer_type,bod_karakter,richting,financieringsvoorbehoud,dd_voorbehoud,gewenste_levering,kosten_type,voorwaarden,bron) ON public.biedingen TO typed_review_action_executor;
CREATE POLICY outer_action_pipeline_read ON public.object_pipeline FOR SELECT TO typed_review_action_executor USING(true);
CREATE POLICY outer_action_pipeline_insert ON public.object_pipeline FOR INSERT TO typed_review_action_executor WITH CHECK(true);
CREATE POLICY outer_action_pipeline_update ON public.object_pipeline FOR UPDATE TO typed_review_action_executor USING(true) WITH CHECK(true);
CREATE POLICY outer_action_bid_read ON public.biedingen FOR SELECT TO typed_review_action_executor USING(true);
CREATE POLICY outer_action_bid_insert ON public.biedingen FOR INSERT TO typed_review_action_executor WITH CHECK(true);
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_live_access(text,text,text),bito_portal_private.review_typed_source_gate(),bito_portal_private.lock_current_release(uuid,integer),bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text),bito_portal_private.review_typed_read_status(uuid,integer,uuid,uuid,uuid,text),bito_portal_private.eligible_offers_internal(text,text,uuid,uuid,integer),bito_portal_private.current_object_terms(uuid,uuid,uuid,uuid),bito_portal_private.runtime_bid_api(text,text,jsonb),bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid),bito_portal_private.lock_commercial_candidate(uuid,uuid) TO typed_review_action_executor;
GRANT CREATE ON SCHEMA bito_portal_private TO typed_review_action_executor;
ALTER FUNCTION bito_portal_private.runtime_v1_action(text,text,text,jsonb) OWNER TO typed_review_action_executor;
REVOKE CREATE ON SCHEMA bito_portal_private FROM typed_review_action_executor;
REVOKE ALL ON FUNCTION bito_portal_private.runtime_v1_action(text,text,text,jsonb),bito_portal_private.runtime_bid_api(text,text,jsonb),bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_v1_action(text,text,text,jsonb) TO typed_review_action_caller;
DO $acl$ BEGIN
 IF has_table_privilege('typed_review_action_caller','public.biedingen','SELECT,INSERT,UPDATE,DELETE') OR has_any_column_privilege('typed_review_action_caller','public.biedingen','SELECT,INSERT,UPDATE')
 OR has_function_privilege('typed_review_action_caller','bito_portal_private.runtime_bid_api(text,text,jsonb)','EXECUTE') OR has_function_privilege('typed_review_action_caller','bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb)','EXECUTE')
 OR has_table_privilege('typed_review_action_executor','bito_portal_private.agreement_template_versions','SELECT')
 OR pg_has_role('typed_review_action_caller','typed_review_action_executor','MEMBER') OR pg_has_role('typed_review_action_executor','typed_review_validator','MEMBER')
 THEN RAISE EXCEPTION 'Outer action privilege boundary breached';END IF;
END $acl$;
\ir test-review-typed-runtime-restricted-publication.sql
SAVEPOINT outer_chain;
SET LOCAL ROLE typed_review_publication_caller;
-- Real publication wrapper through the limited, session-bound caller.
DO $publish$ DECLARE w jsonb;BEGIN
 w:=bito_portal_private.review_typed_publication_session('20000000-0000-4000-8000-000000000750','20000000-0000-4000-8000-000000000761','20000000-0000-4000-8000-000000000702',jsonb_build_object('actie','pauzeren','objectId','20000000-0000-4000-8000-000000000702','id','20000000-0000-4000-8000-000000000701','expectedRevision',5));
 IF w->'concept'->>'status' IS DISTINCT FROM 'gepauzeerd' OR w->'concept'->>'revision' IS DISTINCT FROM '6' THEN RAISE EXCEPTION 'Outer pause failed';END IF;
 w:=bito_portal_private.review_typed_publication_session('20000000-0000-4000-8000-000000000750','20000000-0000-4000-8000-000000000761','20000000-0000-4000-8000-000000000702',jsonb_build_object('actie','publiceren','objectId','20000000-0000-4000-8000-000000000702','id','20000000-0000-4000-8000-000000000701','expectedRevision',6,'expectedConfigRevision',1));
 IF w->'concept'->>'status' IS DISTINCT FROM 'gepubliceerd' OR w->'concept'->>'revision' IS DISTINCT FROM '7' THEN RAISE EXCEPTION 'Outer publish failed';END IF;
END $publish$;
RESET ROLE;
INSERT INTO bito_portal_private.terms_evidence(id,version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,accepted_at)
SELECT gen_random_uuid(),id,terms_hash,'20000000-0000-4000-8000-000000000709','20000000-0000-4000-8000-000000000710','20000000-0000-4000-8000-000000000711',true,now()-interval '1 hour' FROM bito_portal_private.terms_versions WHERE id='20000000-0000-4000-8000-000000000755';
SET LOCAL ROLE typed_review_action_caller;
DO $denied$ BEGIN
 BEGIN PERFORM bito_portal_private.runtime_v1_action('fixture-issuer','fixture-subject','fixture@example.invalid',jsonb_build_object('actie','bod_status','id','20000000-0000-4000-8000-000000000701','revision',7));
 RAISE EXCEPTION 'New revision accessible without NDA';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'terms_not_available' THEN RAISE;END IF;END;
END $denied$;
RESET ROLE;
-- Accept the new revision through the restricted real terms wrapper.
SET LOCAL ROLE typed_review_terms_caller;
DO $accept$ DECLARE k text; v jsonb; a jsonb;BEGIN
 FOREACH k IN ARRAY ARRAY['object_nda','buyer_fee'] LOOP
 v:=bito_portal_private.runtime_v1_terms('fixture-issuer','fixture-subject','fixture@example.invalid','object',jsonb_build_object('actie','lezen','soort',k,'id','20000000-0000-4000-8000-000000000701','revision',7));
 IF v->>'status' IS DISTINCT FROM 'akkoord_verplicht' THEN RAISE EXCEPTION 'Fresh revision receipt required';END IF;
 a:=bito_portal_private.runtime_v1_terms('fixture-issuer','fixture-subject','fixture@example.invalid','object',jsonb_build_object('actie','bevestigen','soort',k,'id','20000000-0000-4000-8000-000000000701','revision',7,'versie',v->>'versie','hash',v->>'hash','bevoegd',true,'akkoord',true));
 IF a->>'status' IS DISTINCT FROM 'geaccepteerd' OR a->>'bewijs' IS NULL THEN RAISE EXCEPTION 'Outer chain receipt not accepted';END IF;
 END LOOP;
END $accept$;
RESET ROLE;
SET LOCAL ROLE typed_review_action_caller;
DO $bid$ DECLARE cmd jsonb; a jsonb; b jsonb;BEGIN
 cmd:=jsonb_build_object('actie','bod','id','20000000-0000-4000-8000-000000000701','revision',7,'requestId','20000000-0000-4000-8000-000000000780','bevestigd',true,'bod',jsonb_build_object('bedrag',295000,'karakter','indicatief','kosten','kk','financiering','geen','dd','ja','geldigTot',to_char((now() at time zone 'Europe/Amsterdam')::date+5,'YYYY-MM-DD'),'levering',NULL,'voorwaarden','Fictief'));
 a:=bito_portal_private.runtime_v1_action('fixture-issuer','fixture-subject','fixture@example.invalid',cmd);
 b:=bito_portal_private.runtime_v1_action('fixture-issuer','fixture-subject','fixture@example.invalid',cmd);
 IF a->>'status' IS DISTINCT FROM 'toegestaan' OR a->>'bewijs' IS NULL OR a->>'bewijs' IS DISTINCT FROM b->>'bewijs' THEN RAISE EXCEPTION 'Outer bid replay mismatch';END IF;
 BEGIN PERFORM bito_portal_private.runtime_v1_action('fixture-issuer','fixture-subject','wrong@example.invalid',cmd);
 RAISE EXCEPTION 'Wrong external identity accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'terms_not_available' THEN RAISE;END IF;END;
END $bid$;
RESET ROLE;
DO $rows$ BEGIN
 IF (SELECT count(*) FROM bito_portal_private.bid_receipts WHERE publication_id='20000000-0000-4000-8000-000000000701' AND revision=7)<>1 OR (SELECT count(*) FROM public.biedingen)<>2 THEN RAISE EXCEPTION 'Outer bid did not register exactly once';END IF;
END $rows$;
INSERT INTO bito_portal_private.terms_evidence_withdrawals SELECT e.id FROM bito_portal_private.terms_evidence e JOIN bito_portal_private.terms_versions v ON v.id=e.version_id WHERE e.receipt_publication_id='20000000-0000-4000-8000-000000000701' AND e.receipt_publication_revision=7 AND v.kind='object_nda';
SET LOCAL ROLE typed_review_action_caller;
DO $withdrawn$ BEGIN
 BEGIN PERFORM bito_portal_private.runtime_v1_action('fixture-issuer','fixture-subject','fixture@example.invalid',jsonb_build_object('actie','bod_status','id','20000000-0000-4000-8000-000000000701','revision',7));
 RAISE EXCEPTION 'Withdrawn NDA remained accessible';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'terms_not_available' THEN RAISE;END IF;END;
END $withdrawn$;
RESET ROLE;
ROLLBACK TO SAVEPOINT outer_chain;
RELEASE SAVEPOINT outer_chain;
\echo 'PASS: actual outer publication and action wrappers, new release, restricted fresh receipts, idempotent restricted CRM bid and withdrawn NDA denial'
