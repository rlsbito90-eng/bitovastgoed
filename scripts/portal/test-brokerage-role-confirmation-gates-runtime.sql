-- Exact command bodies, synthetic supporting tables and dependency functions.
-- No actual user/account/property data. Runs only in the enclosing rollback test.
ALTER TABLE bito_portal_private.publications ADD COLUMN status text NOT NULL DEFAULT 'concept',ADD COLUMN revision integer NOT NULL DEFAULT 0,ADD COLUMN released_revision integer;
ALTER TABLE bito_portal_private.publications ALTER COLUMN id SET DEFAULT gen_random_uuid();
CREATE TABLE bito_portal_private.publication_drafts(publication_id uuid PRIMARY KEY,niveau text,inhoud jsonb,kenmerken jsonb,toestemming_versie uuid,relaties uuid[] DEFAULT '{}',accounts uuid[] DEFAULT '{}',media_voorselectie jsonb);
CREATE TABLE bito_portal_private.publication_versions(publication_id uuid,revision integer,niveau text,toestemming_versie uuid,titel text,regio text,vastgoedtype text,samenvatting text,vraagprijs numeric,jaarhuur numeric,oppervlakte numeric,verhuursituatie text,strategie text,kenmerken jsonb,released_by uuid,PRIMARY KEY(publication_id,revision));
CREATE TABLE bito_portal_private.publication_events(publication_id uuid,revision integer,actie text,actor_id uuid);
CREATE TABLE bito_portal_private.publication_relation_grants(publication_id uuid,revision integer,relatie_id uuid);
CREATE TABLE bito_portal_private.publication_account_grants(publication_id uuid,revision integer,account_id uuid);
CREATE TABLE bito_portal_private.exclusive_release_pins(publication_id uuid,revision integer,mandate_id uuid,PRIMARY KEY(publication_id,revision));
CREATE TABLE bito_portal_private.accounts(id uuid PRIMARY KEY,identity_issuer text,identity_subject text,status text,relatie_id uuid,contactpersoon_id uuid);
CREATE TABLE bito_portal_private.bid_receipts(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,request_id uuid,publication_id uuid,revision integer,account_id uuid,relation_id uuid,contact_id uuid,bid_id uuid,submitted_payload jsonb,UNIQUE(account_id,request_id));
CREATE TABLE bito_portal_private.interest_events(publication_id uuid,revision integer,account_id uuid,relation_id uuid,contact_id uuid,candidate_id uuid,outcome text,kind text,bid_request_id uuid);
CREATE TABLE public.object_pipeline(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,object_id uuid,relatie_id uuid,pipeline_fase text,interesse_niveau text,updated_at timestamptz,UNIQUE(object_id,relatie_id));
CREATE TABLE public.biedingen(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,object_id uuid,relatie_id uuid,object_pipeline_id uuid,bedrag bigint,currency text,bieddatum date,geldig_tot date,status text,offer_type text,bod_karakter text,richting text,financieringsvoorbehoud text,dd_voorbehoud text,gewenste_levering date,kosten_type text,voorwaarden text,bron text);
CREATE FUNCTION bito_portal_private.current_publication_permission(o uuid) RETURNS uuid LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
 SELECT s.id FROM bito_portal_private.seller_permissions s JOIN bito_portal_private.exclusive_mandates m ON m.permission_id=s.id AND m.object_id=s.object_id WHERE s.object_id=o AND s.revoked_at IS NULL AND m.revoked_at IS NULL
$fn$;
CREATE FUNCTION bito_portal_private.assert_reviewed_config_revision(p uuid,r integer) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN IF r IS DISTINCT FROM 1 OR NOT EXISTS(SELECT 1 FROM bito_portal_private.object_terms_config_reviews WHERE publication_id=p) THEN RAISE EXCEPTION 'fixture_config_required';END IF;END $fn$;
-- Intentionally permissive legacy agreement predicate in this fixture: prove
-- the additional legal gate is necessary and cannot be bypassed by legacy OK.
CREATE FUNCTION bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text) RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$ SELECT 'toegestaan'::text $fn$;
CREATE FUNCTION bito_portal_private.lock_commercial_candidate(o uuid,r uuid) RETURNS TABLE(id uuid,phase text,deleted timestamptz) LANGUAGE sql SET search_path=pg_catalog AS $fn$
 SELECT c.id,c.pipeline_fase,NULL::timestamptz FROM public.object_pipeline c WHERE c.object_id=o AND c.relatie_id=r FOR UPDATE
$fn$;
-- Existing pin generation is represented by pre-seeded terms/config pins and
-- this synthetic mandate trigger, not asserted to be production parity.
CREATE FUNCTION bito_portal_private.fixture_pin_mandate() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
 INSERT INTO bito_portal_private.exclusive_release_pins SELECT NEW.publication_id,NEW.revision,m.id
 FROM bito_portal_private.exclusive_mandates m JOIN bito_portal_private.publications p ON p.object_id=m.object_id
 WHERE p.id=NEW.publication_id AND m.permission_id=NEW.toestemming_versie AND m.revoked_at IS NULL;
 RETURN NEW;
END $fn$;
CREATE TRIGGER fixture_pin_mandate AFTER INSERT ON bito_portal_private.publication_versions FOR EACH ROW EXECUTE FUNCTION bito_portal_private.fixture_pin_mandate();
\i scripts/portal/review-brokerage-role-confirmation-gates-runtime.sql
DO $runtime$
DECLARE a uuid:='20000000-0000-4000-8000-000000000001'; sess uuid:='20000000-0000-4000-8000-000000000091';
 o uuid:='20000000-0000-4000-8000-000000000006'; ob uuid:='20000000-0000-4000-8000-000000000007';
 seller uuid:='20000000-0000-4000-8000-000000000003'; buyer uuid:='20000000-0000-4000-8000-000000000004';
 sp uuid:='20000000-0000-4000-8000-000000000702'; p uuid:='20000000-0000-4000-8000-000000000701';
 rid uuid:='20000000-0000-4000-8000-000000000705'; tid uuid:='20000000-0000-4000-8000-000000000707';
 acct uuid:='20000000-0000-4000-8000-000000000709'; contact uuid:='20000000-0000-4000-8000-000000000710';
 inv jsonb; cmd jsonb; first_result jsonb; next_result jsonb; current_review uuid:='20000000-0000-4000-8000-000000000404'; rr record;
BEGIN
 INSERT INTO bito_portal_private.publication_drafts(publication_id,niveau,inhoud,kenmerken,toestemming_versie)
 VALUES(sp,'besloten','{"titel":"Fictief verkoper","regio":"Test","vastgoedtype":"test","samenvatting":"test"}','{}','20000000-0000-4000-8000-000000000801'),
 (p,'besloten','{"titel":"Fictief koper","regio":"Test","vastgoedtype":"test","samenvatting":"test"}','{}','20000000-0000-4000-8000-000000000802');
 -- Current conflicting obligations must deny the exact command, not just a stand-in.
 BEGIN PERFORM bito_portal_private.runtime_v1_internal_publication_command(a,'publiceren',sp,NULL,0,NULL,NULL,1);RAISE EXCEPTION 'Conflicting publication committed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF EXISTS(SELECT 1 FROM bito_portal_private.publication_versions) OR EXISTS(SELECT 1 FROM bito_portal_private.exclusive_release_pins) THEN RAISE EXCEPTION 'Denied command left release rows';END IF;
 -- Remove earlier synthetic conflict only; re-review and confirm the exact current inventory.
 DELETE FROM bito_portal_private.brokerage_revisions WHERE stream_id='20000000-0000-4000-8000-000000000601';
 DELETE FROM bito_portal_private.brokerage_streams WHERE id='20000000-0000-4000-8000-000000000601';
 inv:=bito_portal_private.review_role_obligation_inventory(o);
 INSERT INTO bito_portal_private.brokerage_role_conflict_reviews(id,object_id,role_revision,seller_id,side,obligation_inventory,obligation_fingerprint,review_note,reviewed_by)
 VALUES(current_review,o,1,seller,'verkoper',inv,encode(sha256(convert_to(inv::text,'UTF8')),'hex'),'Fictieve command review',a);
 INSERT INTO bito_portal_private.brokerage_role_mandate_bindings(conflict_review_id,mandate_id,seller_permission_id,permission_evidence_id,classification,review_note,reviewed_by)
 VALUES(current_review,'20000000-0000-4000-8000-000000000811','20000000-0000-4000-8000-000000000801','20000000-0000-4000-8000-000000000202','publication_only','Fictieve binding',a);
 PERFORM bito_portal_private.review_role_confirm(a,sess,o,1,'20000000-0000-4000-8000-000000000504');
 -- A post-insert pin mismatch must roll back the preceding release insert/trigger.
 BEGIN
  UPDATE bito_portal_private.terms_release_pins SET buyer_fee_version=tid,fee_actions=ARRAY['bod'] WHERE publication_id=sp AND revision=1;
  PERFORM bito_portal_private.runtime_v1_internal_publication_command(a,'publiceren',sp,NULL,0,NULL,NULL,1);
  RAISE EXCEPTION 'Seller publication with buyer fee allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF EXISTS(SELECT 1 FROM bito_portal_private.publication_versions) OR EXISTS(SELECT 1 FROM bito_portal_private.exclusive_release_pins) OR EXISTS(SELECT 1 FROM bito_portal_private.publication_events) THEN RAISE EXCEPTION 'Failed post-pin check left writes';END IF;
 first_result:=bito_portal_private.runtime_v1_internal_publication_command(a,'publiceren',sp,NULL,0,NULL,NULL,1);
 IF first_result->>'status' IS DISTINCT FROM 'gepubliceerd' OR NOT EXISTS(SELECT 1 FROM bito_portal_private.publication_versions WHERE publication_id=sp AND revision=1) THEN RAISE EXCEPTION 'Seller publication not stored';END IF;
 -- Exact current buyer-side fee release changed in preceding synthetic fee fixture.
 -- Reconfirm its role, remove synthetic test withdrawal and establish new reviewed evidence.
 DELETE FROM bito_portal_private.terms_version_withdrawals WHERE version_id=tid;
 FOR rr IN SELECT * FROM (VALUES('buyer_engagement',821),('buyer_fee',822)) v(kind,num) LOOP
  INSERT INTO bito_portal_private.brokerage_role_evidence(id,object_id,role_revision,party_id,kind,release_id,snapshot_id,body_hash,artifact_id,artifact_hash,agreed_at,registered_by)
  SELECT ('20000000-0000-4000-8000-'||lpad(rr.num::text,12,'0'))::uuid,ob,1,buyer,rr.kind,d.id,s.id,s.body_hash,gen_random_uuid(),repeat('c',64),clock_timestamp()-interval '1 hour',a
  FROM bito_portal_private.agreement_document_releases d JOIN bito_portal_private.agreement_template_versions s ON s.id=d.snapshot_id WHERE d.id=rid;
  INSERT INTO bito_portal_private.brokerage_role_evidence_reviews(evidence_id,decision,review_note,reviewed_by)
  VALUES(('20000000-0000-4000-8000-'||lpad(rr.num::text,12,'0'))::uuid,'verified','Fictieve command review',a);
 END LOOP;
 PERFORM bito_portal_private.review_role_confirm(a,sess,ob,1,'20000000-0000-4000-8000-000000000505');
 PERFORM bito_portal_private.runtime_v1_internal_publication_command(a,'publiceren',p,NULL,0,NULL,NULL,1);
 INSERT INTO bito_portal_private.accounts VALUES(acct,'fixture-issuer','fixture-subject','goedgekeurd',buyer,contact);
 cmd:=jsonb_build_object('actie','bod','id',p,'revision',1,'requestId','20000000-0000-4000-8000-000000000831','bevestigd',true,'bod',
 jsonb_build_object('bedrag',285000,'karakter','indicatief','kosten','kk','financiering','geen','dd','ja','geldigTot',to_char((now() at time zone 'Europe/Amsterdam')::date+5,'YYYY-MM-DD'),'levering',NULL,'voorwaarden','Fictief'));
 -- Legacy status returns OK. Only the exact receipt gate must deny.
 BEGIN
  UPDATE bito_portal_private.terms_evidence SET receipt_publication_revision=2 WHERE version_id=tid;
  PERFORM bito_portal_private.runtime_bid_api('fixture-issuer','fixture-subject',cmd);
  RAISE EXCEPTION 'Wrong publication receipt allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF EXISTS(SELECT 1 FROM public.biedingen) OR EXISTS(SELECT 1 FROM public.object_pipeline) OR EXISTS(SELECT 1 FROM bito_portal_private.bid_receipts) OR EXISTS(SELECT 1 FROM bito_portal_private.interest_events) THEN RAISE EXCEPTION 'Denied bid left writes';END IF;
 first_result:=bito_portal_private.runtime_bid_api('fixture-issuer','fixture-subject',cmd);
 next_result:=bito_portal_private.runtime_bid_api('fixture-issuer','fixture-subject',cmd);
 IF first_result->>'bewijs' IS NULL OR first_result->>'bewijs' IS DISTINCT FROM next_result->>'bewijs' OR
 (SELECT count(*) FROM public.biedingen)<>1 OR (SELECT count(*) FROM public.object_pipeline)<>1 OR (SELECT count(*) FROM bito_portal_private.bid_receipts)<>1 OR (SELECT count(*) FROM bito_portal_private.interest_events)<>1
 THEN RAISE EXCEPTION 'Bid persistence or replay mismatch';END IF;
 -- Existing replay remains read-only. A new request after revocation is denied.
 INSERT INTO bito_portal_private.terms_evidence_withdrawals SELECT id FROM bito_portal_private.terms_evidence WHERE version_id=tid;
 BEGIN PERFORM bito_portal_private.runtime_bid_api('fixture-issuer','fixture-subject',jsonb_set(cmd,'{requestId}',to_jsonb('20000000-0000-4000-8000-000000000832'::text)));RAISE EXCEPTION 'New bid after withdrawal allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF (SELECT count(*) FROM public.biedingen)<>1 THEN RAISE EXCEPTION 'Revoked receipt changed stored bid';END IF;
 -- Emergency pause is intentionally not gated on current legal readiness.
 PERFORM bito_portal_private.runtime_v1_internal_publication_command(a,'pauzeren',p,NULL,1);
 IF (SELECT status FROM bito_portal_private.publications WHERE id=p) IS DISTINCT FROM 'gepauzeerd' THEN RAISE EXCEPTION 'Pause blocked';END IF;
END $runtime$;
SELECT 'EXACT_RUNTIME_COMMANDS_DISPOSABLE_PASS' AS result;
