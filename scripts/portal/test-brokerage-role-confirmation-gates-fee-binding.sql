-- Synthetic tables reproduce only the referenced production column types.
-- Executed inside the disposable confirmation rehearsal's transaction.
CREATE TABLE bito_portal_private.publications(id uuid PRIMARY KEY,object_id uuid NOT NULL);
CREATE TABLE bito_portal_private.terms_release_pins(publication_id uuid,revision integer,buyer_fee_version uuid,fee_actions text[],PRIMARY KEY(publication_id,revision));
CREATE TABLE bito_portal_private.object_terms_config_reviews(id uuid PRIMARY KEY,publication_id uuid,snapshot jsonb NOT NULL);
CREATE TABLE bito_portal_private.object_terms_config_pins(publication_id uuid,revision integer,review_id uuid,PRIMARY KEY(publication_id,revision));
CREATE TABLE bito_portal_private.terms_versions(id uuid PRIMARY KEY,object_id uuid,kind text,terms text,terms_hash text,valid_from timestamptz,valid_until timestamptz);
CREATE TABLE bito_portal_private.object_fee_metadata(terms_id uuid PRIMARY KEY,basis_points integer);
CREATE TABLE bito_portal_private.terms_version_withdrawals(version_id uuid PRIMARY KEY);
CREATE TABLE bito_portal_private.terms_evidence(id uuid PRIMARY KEY,version_id uuid,terms_hash text,account_id uuid,relation_id uuid,contact_id uuid,authority_attested boolean,accepted_at timestamptz,valid_until timestamptz,receipt_publication_id uuid,receipt_publication_revision integer,receipt_fee_bp integer);
CREATE TABLE bito_portal_private.terms_evidence_withdrawals(evidence_id uuid PRIMARY KEY);
\i scripts/portal/review-brokerage-role-confirmation-gates-fee-binding.sql
DO $test$
DECLARE o uuid:='20000000-0000-4000-8000-000000000007';
 seller_o uuid:='20000000-0000-4000-8000-000000000006';
 p uuid:='20000000-0000-4000-8000-000000000701'; sp uuid:='20000000-0000-4000-8000-000000000702';
 cfg uuid:='20000000-0000-4000-8000-000000000703'; scfg uuid:='20000000-0000-4000-8000-000000000704';
 rid uuid:='20000000-0000-4000-8000-000000000705'; sid uuid:='20000000-0000-4000-8000-000000000706';
 tid uuid:='20000000-0000-4000-8000-000000000707'; eid uuid:='20000000-0000-4000-8000-000000000708';
 a uuid:='20000000-0000-4000-8000-000000000709'; c uuid:='20000000-0000-4000-8000-000000000710';
 b uuid:='20000000-0000-4000-8000-000000000004'; other uuid:='20000000-0000-4000-8000-000000000711';
 n timestamptz:=clock_timestamp(); body text:='Fictief {{fee_percentage}} procent'; rendered text:='Fictief 2,00 procent'; snap jsonb; h text;
BEGIN
 INSERT INTO bito_portal_private.publications VALUES(p,o),(sp,seller_o);
 INSERT INTO bito_portal_private.agreement_template_versions(id,template_key,kind,body,body_hash)
 VALUES(sid,'buyer_fee_nl','buyer_fee',body,encode(sha256(convert_to(body,'UTF8')),'hex'));
 INSERT INTO bito_portal_private.agreement_document_releases(id,template_key,snapshot_id,released_at,official_version) VALUES(rid,'buyer_fee_nl',sid,n-interval '2 days',2);
 h:=encode(sha256(convert_to(rendered,'UTF8')),'hex');
 snap:=jsonb_build_object('selection',jsonb_build_object('clauses','[]'::jsonb,'fee',jsonb_build_object('vereist',true,'percentageBp',200,'voor',ARRAY['bod'])),
 'sources',jsonb_build_array(jsonb_build_object('key','buyer_fee','releaseId',rid,'version',2)),
 'nda',null,'fee',rendered,'percentageBp',200,'voor',ARRAY['bod']);
 INSERT INTO bito_portal_private.object_terms_config_reviews VALUES(cfg,p,snap),
 (scfg,sp,'{"selection":{"clauses":[],"fee":{"vereist":false}},"sources":[],"nda":null,"fee":null,"percentageBp":null,"voor":[]}'::jsonb);
 INSERT INTO bito_portal_private.object_terms_config_pins VALUES(p,1,cfg),(p,2,cfg),(sp,1,scfg);
 INSERT INTO bito_portal_private.terms_versions VALUES(tid,o,'buyer_fee',rendered,h,n-interval '1 day',NULL);
 INSERT INTO bito_portal_private.object_fee_metadata VALUES(tid,200);
 INSERT INTO bito_portal_private.terms_release_pins VALUES(p,1,tid,ARRAY['bod']),(p,2,tid,ARRAY['bod']),(sp,1,NULL,'{}');
 -- Publication readiness is not acceptance by an investor.
 PERFORM bito_portal_private.review_role_fee_binding(p,1,o,'koper',rid,NULL,NULL,NULL,false,n);
 PERFORM bito_portal_private.review_role_fee_binding(sp,1,seller_o,'verkoper',NULL,NULL,NULL,NULL,false,n);
 BEGIN PERFORM bito_portal_private.review_role_fee_binding(p,1,o,'verkoper',NULL,NULL,NULL,NULL,false,n);RAISE EXCEPTION 'Seller side fee allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_role_fee_binding(p,1,o,'koper',rid,a,b,c,true,n);RAISE EXCEPTION 'Missing receipt allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 INSERT INTO bito_portal_private.terms_evidence VALUES(eid,tid,h,a,b,c,true,n-interval '1 hour',NULL,p,1,200);
 IF bito_portal_private.review_role_fee_binding(p,1,o,'koper',rid,a,b,c,true,n) IS DISTINCT FROM eid THEN RAISE EXCEPTION 'Exact receipt not returned';END IF;
 BEGIN PERFORM bito_portal_private.review_role_fee_binding(p,2,o,'koper',rid,a,b,c,true,n);RAISE EXCEPTION 'Reused prior publication receipt allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_role_fee_binding(p,1,o,'koper',rid,a,other,c,true,n);RAISE EXCEPTION 'Wrong relation allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_role_fee_binding(p,1,o,'koper',rid,a,b,other,true,n);RAISE EXCEPTION 'Wrong contact allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_role_fee_binding(p,1,o,'koper',rid,other,b,c,true,n);RAISE EXCEPTION 'Wrong account allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_role_fee_binding(p,1,seller_o,'koper',rid,a,b,c,true,n);RAISE EXCEPTION 'Wrong object allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_role_fee_binding(p,1,o,'koper','20000000-0000-4000-8000-000000000114',a,b,c,true,n);RAISE EXCEPTION 'Wrong release allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 -- Corruption probes run against disposable fixtures only.
 UPDATE bito_portal_private.object_terms_config_reviews SET snapshot=jsonb_set(snap,'{sources}',(snap->'sources')||(snap->'sources')) WHERE id=cfg;
 BEGIN PERFORM bito_portal_private.review_role_fee_binding(p,1,o,'koper',rid,a,b,c,true,n);RAISE EXCEPTION 'Ambiguous source allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 UPDATE bito_portal_private.object_terms_config_reviews SET snapshot=jsonb_set(snap,'{fee}',to_jsonb('Andere tekst'::text)) WHERE id=cfg;
 BEGIN PERFORM bito_portal_private.review_role_fee_binding(p,1,o,'koper',rid,a,b,c,true,n);RAISE EXCEPTION 'Wrong rendered text allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 UPDATE bito_portal_private.object_terms_config_reviews SET snapshot=snap WHERE id=cfg;
 UPDATE bito_portal_private.object_fee_metadata SET basis_points=100 WHERE terms_id=tid;
 BEGIN PERFORM bito_portal_private.review_role_fee_binding(p,1,o,'koper',rid,a,b,c,true,n);RAISE EXCEPTION 'Wrong percentage allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 UPDATE bito_portal_private.object_fee_metadata SET basis_points=200 WHERE terms_id=tid;
 INSERT INTO bito_portal_private.terms_evidence_withdrawals VALUES(eid);
 BEGIN PERFORM bito_portal_private.review_role_fee_binding(p,1,o,'koper',rid,a,b,c,true,n);RAISE EXCEPTION 'Withdrawn receipt allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 DELETE FROM bito_portal_private.terms_evidence_withdrawals;
 INSERT INTO bito_portal_private.terms_version_withdrawals VALUES(tid);
 BEGIN PERFORM bito_portal_private.review_role_fee_binding(p,1,o,'koper',rid,a,b,c,true,n);RAISE EXCEPTION 'Withdrawn terms allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $test$;
SELECT 'EXACT_FEE_BINDING_DISPOSABLE_PASS' AS result;
