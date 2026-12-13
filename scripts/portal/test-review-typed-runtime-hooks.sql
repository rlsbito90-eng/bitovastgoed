-- Run after typed binding fixture, before destructive renderer probes.
-- Role/mandate assertions are synthetic dependencies here; their full separate
-- regression suite is not replaced. Exact command and pin source is exercised.
CREATE TABLE public.user_roles(user_id uuid,role text);
CREATE TABLE bito_portal_private.publication_drafts(publication_id uuid PRIMARY KEY,niveau text,inhoud jsonb,kenmerken jsonb,toestemming_versie uuid,relaties uuid[] DEFAULT '{}',accounts uuid[] DEFAULT '{}',media_voorselectie jsonb);
ALTER TABLE bito_portal_private.publication_versions ADD COLUMN niveau text,ADD COLUMN toestemming_versie uuid,ADD COLUMN titel text,ADD COLUMN regio text,ADD COLUMN vastgoedtype text,ADD COLUMN samenvatting text,ADD COLUMN vraagprijs numeric,ADD COLUMN jaarhuur numeric,ADD COLUMN oppervlakte numeric,ADD COLUMN verhuursituatie text,ADD COLUMN strategie text,ADD COLUMN kenmerken jsonb,ADD COLUMN released_by uuid;
ALTER TABLE bito_portal_private.publication_versions ALTER COLUMN released_at SET DEFAULT now();
ALTER TABLE bito_portal_private.publications ALTER COLUMN id SET DEFAULT gen_random_uuid();
CREATE TABLE bito_portal_private.publication_events(publication_id uuid,revision integer,actie text,actor_id uuid);
CREATE TABLE bito_portal_private.publication_relation_grants(publication_id uuid,revision integer,relatie_id uuid);
CREATE TABLE bito_portal_private.publication_account_grants(publication_id uuid,revision integer,account_id uuid);
CREATE TABLE bito_portal_private.exclusive_release_pins(publication_id uuid,revision integer,mandate_id uuid,PRIMARY KEY(publication_id,revision));
CREATE TABLE bito_portal_private.brokerage_role_mandate_bindings(conflict_review_id uuid,mandate_id uuid,seller_permission_id uuid);
CREATE TABLE bito_portal_private.object_terms_configs(publication_id uuid PRIMARY KEY,revision integer,selection jsonb,sources jsonb,nda_text text,fee_text text,fee_bps integer,fee_actions text[]);
CREATE TABLE bito_portal_private.platform_document_activations(terms_id uuid PRIMARY KEY);
ALTER TABLE bito_portal_private.terms_versions ADD COLUMN version_no integer,ADD COLUMN issued_by uuid;
ALTER TABLE bito_portal_private.terms_versions ALTER COLUMN id SET DEFAULT gen_random_uuid(),ALTER COLUMN valid_from SET DEFAULT now();
ALTER TABLE bito_portal_private.terms_release_pins ALTER COLUMN pinned_at SET DEFAULT now();
ALTER TABLE bito_portal_private.accounts ADD COLUMN identity_issuer text,ADD COLUMN identity_subject text;
CREATE TABLE bito_portal_private.bid_receipts(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,request_id uuid,publication_id uuid,revision integer,account_id uuid,relation_id uuid,contact_id uuid,bid_id uuid,submitted_payload jsonb,UNIQUE(account_id,request_id));
CREATE TABLE bito_portal_private.interest_events(publication_id uuid,revision integer,account_id uuid,relation_id uuid,contact_id uuid,candidate_id uuid,outcome text,kind text,bid_request_id uuid);
CREATE TABLE public.object_pipeline(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,object_id uuid,relatie_id uuid,pipeline_fase text,interesse_niveau text,updated_at timestamptz,UNIQUE(object_id,relatie_id));
CREATE TABLE public.biedingen(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,object_id uuid,relatie_id uuid,object_pipeline_id uuid,bedrag bigint,currency text,bieddatum date,geldig_tot date,status text,offer_type text,bod_karakter text,richting text,financieringsvoorbehoud text,dd_voorbehoud text,gewenste_levering date,kosten_type text,voorwaarden text,bron text);
CREATE TABLE bito_portal_private.fixture_role_refs(object_id uuid PRIMARY KEY,refs jsonb,permitted boolean,permission uuid);
CREATE FUNCTION bito_portal_private.review_role_required_refs(o uuid,n timestamptz) RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT refs FROM bito_portal_private.fixture_role_refs WHERE object_id=o AND permitted$$;
CREATE FUNCTION bito_portal_private.review_role_assert_action(o uuid,b uuid,act text) RETURNS void LANGUAGE plpgsql AS $$BEGIN IF NOT EXISTS(SELECT 1 FROM bito_portal_private.fixture_role_refs WHERE object_id=o AND permitted) THEN RAISE EXCEPTION 'fixture_role_denied' USING ERRCODE='42501';END IF;END$$;
CREATE FUNCTION bito_portal_private.review_role_bound_publication_permission(o uuid,r uuid,e uuid,n timestamptz) RETURNS uuid LANGUAGE sql STABLE AS $$SELECT permission FROM bito_portal_private.fixture_role_refs WHERE object_id=o AND permitted AND refs->>'conflict_review_id'=r::text AND refs->>'permission_id'=e::text$$;
-- Consent and confirmed brokerage role are separate prerequisites.
CREATE FUNCTION bito_portal_private.current_publication_permission(p_object uuid) RETURNS uuid LANGUAGE sql STABLE AS $$SELECT permission FROM bito_portal_private.fixture_role_refs WHERE object_id=p_object$$;
-- Permissive legacy status deliberately tests the new write gate in isolation.
CREATE FUNCTION bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text) RETURNS text LANGUAGE sql STABLE AS $$SELECT 'toegestaan'::text$$;
CREATE FUNCTION bito_portal_private.lock_commercial_candidate(o uuid,r uuid) RETURNS TABLE(id uuid,phase text,deleted timestamptz) LANGUAGE sql AS $$SELECT c.id,c.pipeline_fase,NULL::timestamptz FROM public.object_pipeline c WHERE c.object_id=o AND c.relatie_id=r FOR UPDATE$$;
CREATE FUNCTION bito_portal_private.lock_current_release(p_id uuid,p_revision integer) RETURNS uuid LANGUAGE sql AS $locker$ SELECT p.object_id FROM bito_portal_private.publications p WHERE p.id=p_id AND p.status='gepubliceerd' AND p.released_revision=p_revision FOR SHARE OF p $locker$;
\ir review-typed-runtime-source.sql
\ir review-typed-runtime-hooks.sql
\ir test-review-typed-runtime-config-receipts-setup.sql
CREATE FUNCTION bito_portal_private.fixture_pin_typed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO bito_portal_private.exclusive_release_pins SELECT NEW.publication_id,NEW.revision,m.mandate_id
 FROM bito_portal_private.publications p JOIN bito_portal_private.fixture_role_refs f ON f.object_id=p.object_id
 JOIN bito_portal_private.brokerage_role_mandate_bindings m ON m.conflict_review_id=(f.refs->>'conflict_review_id')::uuid
 WHERE p.id=NEW.publication_id AND m.seller_permission_id=NEW.toestemming_versie;
 PERFORM bito_portal_private.pin_reviewed_object_config(NEW.publication_id,NEW.revision,NEW.released_by);
 RETURN NEW;
END $$;
CREATE TRIGGER fixture_pin_typed AFTER INSERT ON bito_portal_private.publication_versions FOR EACH ROW EXECUTE FUNCTION bito_portal_private.fixture_pin_typed();
-- Synthetic fixture only: cover all sources referenced by this test, including
-- operator and review inputs added by the typed renderer.
DO $$DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['public.user_roles','bito_portal_private.publications','bito_portal_private.publication_versions','bito_portal_private.publication_drafts','bito_portal_private.fixture_role_refs','bito_portal_private.brokerage_role_drafts','bito_portal_private.brokerage_role_mandate_bindings','bito_portal_private.exclusive_release_pins','bito_portal_private.agreement_document_releases','bito_portal_private.agreement_template_versions','bito_portal_private.agreement_template_reviews','bito_portal_private.operator_profile_revisions','bito_portal_private.object_terms_configs','bito_portal_private.object_terms_config_reviews','bito_portal_private.object_terms_config_pins','bito_portal_private.terms_release_pins','bito_portal_private.terms_versions','bito_portal_private.terms_version_withdrawals','bito_portal_private.object_fee_metadata','bito_portal_private.platform_document_activations','bito_portal_private.accounts','bito_portal_private.terms_evidence','bito_portal_private.terms_evidence_withdrawals'] LOOP
 EXECUTE format('CREATE TRIGGER fixture_typed_writer BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_typed_source_writer()',t);
 END LOOP;
END$$;
DO $test$
DECLARE p uuid:='20000000-0000-4000-8000-000000000701';o uuid:='20000000-0000-4000-8000-000000000702';
 sp uuid:='20000000-0000-4000-8000-000000000703';so uuid:='20000000-0000-4000-8000-000000000704';
 cfg uuid:='20000000-0000-4000-8000-000000000705';scfg uuid:='20000000-0000-4000-8000-000000000706';
 a uuid:='20000000-0000-4000-8000-000000000709';b uuid:='20000000-0000-4000-8000-000000000710';c uuid:='20000000-0000-4000-8000-000000000711';
 actor uuid:='20000000-0000-4000-8000-000000000750';perm uuid:='20000000-0000-4000-8000-000000000751';review uuid:='20000000-0000-4000-8000-000000000752';
 sper uuid:='20000000-0000-4000-8000-000000000753';sreview uuid:='20000000-0000-4000-8000-000000000754';
 platform uuid:='20000000-0000-4000-8000-000000000755';rel uuid:='20000000-0000-4000-8000-000000000201';
 pin record;nextpin record;v record;cmd jsonb;result jsonb;again jsonb;n timestamptz:=now();
BEGIN
 INSERT INTO public.user_roles VALUES(actor,'admin');
 INSERT INTO bito_portal_private.fixture_role_refs VALUES
 (o,jsonb_build_object('role_revision',1,'side','koper','buyer_release_id',rel,'conflict_review_id',review,'permission_id',perm),true,perm),
 (so,jsonb_build_object('role_revision',1,'side','verkoper','buyer_release_id',NULL,'conflict_review_id',sreview,'permission_id',sper),true,sper);
 INSERT INTO bito_portal_private.brokerage_role_mandate_bindings VALUES(review,review,perm),(sreview,sreview,sper);
 INSERT INTO bito_portal_private.publication_drafts(publication_id,niveau,inhoud,kenmerken,toestemming_versie)
 VALUES(p,'besloten','{"titel":"Fictief koper","regio":"Test","vastgoedtype":"test","samenvatting":"test"}','{}',perm),
 (sp,'besloten','{"titel":"Fictief verkoper","regio":"Test","vastgoedtype":"test","samenvatting":"test"}','{}',sper);
 INSERT INTO bito_portal_private.object_terms_configs
 SELECT publication_id,config_revision,snapshot->'selection',snapshot->'sources',snapshot->>'nda',snapshot->>'fee',(snapshot->>'percentageBp')::integer,
 ARRAY(SELECT jsonb_array_elements_text(snapshot->'voor')) FROM bito_portal_private.object_terms_config_reviews;
 UPDATE bito_portal_private.terms_versions SET version_no=1;
 INSERT INTO bito_portal_private.terms_versions(id,kind,object_id,version_no,terms,terms_hash,valid_from,issued_by)
 VALUES(platform,'platform_nda',NULL,1,'Fictieve platform NDA',encode(sha256(convert_to('Fictieve platform NDA','UTF8')),'hex'),n-interval '1 day',actor);
 INSERT INTO bito_portal_private.platform_document_activations VALUES(platform);
 UPDATE bito_portal_private.accounts SET identity_issuer='fixture-issuer',identity_subject='fixture-subject' WHERE id=a;
 UPDATE bito_portal_private.publications SET status='gepauzeerd' WHERE id IN (p,sp);
 -- Actual typed configuration save and review; rollback just this test branch
 -- to retain the baseline configuration IDs used by the remaining assertions.
 BEGIN
  DECLARE chosen jsonb; saved jsonb; reviewed jsonb;
  BEGIN
   SELECT snapshot->'selection' INTO STRICT chosen FROM bito_portal_private.object_terms_config_reviews WHERE id=cfg;
   DELETE FROM bito_portal_private.object_terms_config_reviews WHERE id=cfg;
   DELETE FROM bito_portal_private.object_terms_configs WHERE publication_id=p;
   saved:=bito_portal_private.runtime_object_config(actor,jsonb_build_object('actie','opslaan','publicationId',p,'objectId',o,'expectedPublicationRevision',2,'expectedConfigRevision',0,'selection',chosen));
   IF saved->'config'->>'revision' IS DISTINCT FROM '1' OR saved->'config'->>'reviewed' IS DISTINCT FROM 'false' OR saved->'config'->'selection' IS DISTINCT FROM chosen THEN RAISE EXCEPTION 'Typed config save failed';END IF;
   reviewed:=bito_portal_private.runtime_object_config(actor,jsonb_build_object('actie','beoordelen','publicationId',p,'objectId',o,'expectedPublicationRevision',2,'expectedConfigRevision',1,'reviewer','Fictief','reference','Fixture actual config'));
   IF reviewed->'config'->>'reviewed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Typed config review failed';END IF;
   BEGIN
    PERFORM bito_portal_private.runtime_object_config(actor,jsonb_build_object('actie','opslaan','publicationId',p,'objectId',o,'expectedPublicationRevision',2,'expectedConfigRevision',1,'selection','{"clauses":[],"fee":{"vereist":false}}'::jsonb));
    RAISE EXCEPTION 'Legacy selection accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
   RAISE EXCEPTION 'rollback_config_fixture' USING ERRCODE='P0002';
  END;
 EXCEPTION WHEN no_data_found THEN IF SQLERRM<>'rollback_config_fixture' THEN RAISE;END IF;
 END;
 -- Failed source/role checks must not leave new release or terms writes.
 BEGIN
 UPDATE bito_portal_private.fixture_role_refs SET permitted=false WHERE object_id=o;
 PERFORM bito_portal_private.runtime_v1_internal_publication_command(actor,'publiceren',p,NULL,2,NULL,NULL,1);
 RAISE EXCEPTION 'Unconfirmed role accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN
 UPDATE bito_portal_private.object_terms_configs SET fee_text='Afwijkend' WHERE publication_id=p;
 UPDATE bito_portal_private.object_terms_config_reviews SET snapshot=jsonb_set(snapshot,'{fee}',to_jsonb('Afwijkend'::text)) WHERE id=cfg;
 PERFORM bito_portal_private.runtime_v1_internal_publication_command(actor,'publiceren',p,NULL,2,NULL,NULL,1);
 RAISE EXCEPTION 'Changed rendered text accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF EXISTS(SELECT 1 FROM bito_portal_private.publication_versions WHERE revision=3) OR (SELECT count(*) FROM bito_portal_private.terms_versions)<>3 THEN RAISE EXCEPTION 'Denied publication left rows';END IF;
 result:=bito_portal_private.runtime_v1_internal_publication_command(actor,'publiceren',p,NULL,2,NULL,NULL,1);
 IF result->>'status' IS DISTINCT FROM 'gepubliceerd' THEN RAISE EXCEPTION 'Typed publication failed';END IF;
 SELECT * INTO STRICT pin FROM bito_portal_private.terms_release_pins WHERE publication_id=p AND revision=3;
 IF pin.buyer_fee_version='20000000-0000-4000-8000-000000000708'::uuid OR pin.object_nda_version='20000000-0000-4000-8000-000000000707'::uuid THEN RAISE EXCEPTION 'Reused prior terms';END IF;
 PERFORM bito_portal_private.runtime_v1_internal_publication_command(actor,'publiceren',sp,NULL,2,NULL,NULL,1);
 IF EXISTS(SELECT 1 FROM bito_portal_private.terms_release_pins WHERE publication_id=sp AND revision=3 AND buyer_fee_version IS NOT NULL) THEN RAISE EXCEPTION 'Seller-side fee issued';END IF;
 cmd:=jsonb_build_object('actie','bod','id',p,'revision',3,'requestId','20000000-0000-4000-8000-000000000756','bevestigd',true,'bod',
 jsonb_build_object('bedrag',285000,'karakter','indicatief','kosten','kk','financiering','geen','dd','ja','geldigTot',to_char((now() at time zone 'Europe/Amsterdam')::date+5,'YYYY-MM-DD'),'levering',NULL,'voorwaarden','Fictief'));
 BEGIN PERFORM bito_portal_private.runtime_bid_api('fixture-issuer','fixture-subject',cmd);RAISE EXCEPTION 'Prior publication receipt accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF EXISTS(SELECT 1 FROM public.biedingen) OR EXISTS(SELECT 1 FROM public.object_pipeline) OR EXISTS(SELECT 1 FROM bito_portal_private.bid_receipts) THEN RAISE EXCEPTION 'Denied bid left rows';END IF;
 -- Actual investor read/accept path, NDA first and then fee, not direct inserts.
 FOR v IN SELECT * FROM bito_portal_private.terms_versions WHERE id IN(pin.object_nda_version,pin.buyer_fee_version) ORDER BY CASE kind WHEN 'object_nda' THEN 0 ELSE 1 END LOOP
  result:=bito_portal_private.runtime_v1_terms('fixture-issuer','fixture-subject','fixture@example.invalid','object',jsonb_build_object('actie','lezen','soort',v.kind,'id',p,'revision',3));
  IF result->>'status' IS DISTINCT FROM 'akkoord_verplicht' OR result->>'hash' IS DISTINCT FROM v.terms_hash THEN RAISE EXCEPTION 'Typed receipt read mismatch';END IF;
  BEGIN
   PERFORM bito_portal_private.runtime_v1_terms('fixture-issuer','fixture-subject','fixture@example.invalid','object',jsonb_build_object('actie','bevestigen','soort',v.kind,'id',p,'revision',3,'versie',v.id,'hash',repeat('0',64),'bevoegd',true,'akkoord',true));
   RAISE EXCEPTION 'Wrong hash accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'terms_revision_conflict' THEN RAISE;END IF;END;
  result:=bito_portal_private.runtime_v1_terms('fixture-issuer','fixture-subject','fixture@example.invalid','object',jsonb_build_object('actie','bevestigen','soort',v.kind,'id',p,'revision',3,'versie',v.id,'hash',v.terms_hash,'bevoegd',true,'akkoord',true));
  IF result->>'status' IS DISTINCT FROM 'geaccepteerd' OR result->>'bewijs' IS NULL THEN RAISE EXCEPTION 'Typed receipt acceptance failed';END IF;
 END LOOP;
 result:=bito_portal_private.runtime_bid_api('fixture-issuer','fixture-subject',cmd);
 again:=bito_portal_private.runtime_bid_api('fixture-issuer','fixture-subject',cmd);
 IF result->>'bewijs' IS NULL OR result->>'bewijs' IS DISTINCT FROM again->>'bewijs' OR (SELECT count(*) FROM public.biedingen)<>1 OR (SELECT count(*) FROM bito_portal_private.interest_events)<>1 THEN RAISE EXCEPTION 'Bid or idempotency mismatch';END IF;
 INSERT INTO bito_portal_private.terms_evidence_withdrawals SELECT id FROM bito_portal_private.terms_evidence WHERE version_id=pin.object_nda_version;
 BEGIN PERFORM bito_portal_private.runtime_bid_api('fixture-issuer','fixture-subject',jsonb_set(cmd,'{requestId}',to_jsonb(gen_random_uuid())));RAISE EXCEPTION 'Withdrawn NDA accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM bito_portal_private.runtime_bid_api('fixture-issuer','fixture-subject',cmd);RAISE EXCEPTION 'Withdrawn NDA retry accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF (SELECT count(*) FROM public.biedingen)<>1 THEN RAISE EXCEPTION 'Revoked bid left writes';END IF;
 PERFORM bito_portal_private.runtime_v1_internal_publication_command(actor,'pauzeren',p,NULL,3);
 PERFORM bito_portal_private.runtime_v1_internal_publication_command(actor,'publiceren',p,NULL,4,NULL,NULL,1);
 SELECT * INTO STRICT nextpin FROM bito_portal_private.terms_release_pins WHERE publication_id=p AND revision=5;
 IF nextpin.buyer_fee_version=pin.buyer_fee_version OR nextpin.object_nda_version=pin.object_nda_version THEN RAISE EXCEPTION 'Republished terms reused';END IF;
 BEGIN PERFORM bito_portal_private.runtime_bid_api('fixture-issuer','fixture-subject',jsonb_set(jsonb_set(cmd,'{revision}','5'),'{requestId}',to_jsonb(gen_random_uuid())));RAISE EXCEPTION 'Old receipt accepted after republish';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $test$;
\echo 'PASS: exact typed configuration save/review, publication, investor read/accept, pin and bid command sources; rollback, fresh terms, revoked NDA denial and idempotent bid'
\ir test-review-typed-runtime-evaluator.sql
\ir test-review-typed-runtime-session-config.sql
\ir test-review-typed-runtime-read-status.sql
\ir test-review-typed-runtime-outer-chain.sql
