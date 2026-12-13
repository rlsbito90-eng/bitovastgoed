-- Run within test-review-render-released-template.sql's disposable transaction.
CREATE TABLE bito_portal_private.publications(id uuid primary key,object_id uuid,status text,revision integer,released_revision integer);
CREATE TABLE bito_portal_private.publication_versions(publication_id uuid,revision integer,released_at timestamptz,primary key(publication_id,revision));
CREATE TABLE bito_portal_private.brokerage_role_drafts(object_id uuid,revision integer,proposed_side text,primary key(object_id,revision));
CREATE TABLE bito_portal_private.object_terms_config_reviews(id uuid primary key,publication_id uuid,config_revision integer,snapshot jsonb,reviewer text,reference text,recorded_at timestamptz);
CREATE TABLE bito_portal_private.object_terms_config_pins(publication_id uuid,revision integer,review_id uuid,primary key(publication_id,revision));
CREATE TABLE bito_portal_private.terms_release_pins(publication_id uuid,revision integer,platform_version uuid,object_nda_version uuid,buyer_fee_version uuid,fee_actions text[],pinned_at timestamptz,primary key(publication_id,revision));
CREATE TABLE bito_portal_private.terms_versions(id uuid primary key,object_id uuid,kind text,terms text,terms_hash text,valid_from timestamptz,valid_until timestamptz);
CREATE TABLE bito_portal_private.terms_version_withdrawals(version_id uuid primary key);
CREATE TABLE bito_portal_private.object_fee_metadata(terms_id uuid primary key,basis_points integer);
CREATE TABLE bito_portal_private.accounts(id uuid primary key,status text,relatie_id uuid,contactpersoon_id uuid,approved_at timestamptz);
CREATE TABLE bito_portal_private.terms_evidence(id uuid primary key,version_id uuid,terms_hash text,account_id uuid,relation_id uuid,contact_id uuid,authority_attested boolean,accepted_at timestamptz,valid_until timestamptz,receipt_publication_id uuid,receipt_publication_revision integer,receipt_fee_bp integer);
CREATE TABLE bito_portal_private.terms_evidence_withdrawals(evidence_id uuid primary key);
\ir review-typed-publication-binding.sql
DO $test$
DECLARE
 p uuid:='20000000-0000-4000-8000-000000000701';o uuid:='20000000-0000-4000-8000-000000000702';
 sp uuid:='20000000-0000-4000-8000-000000000703';so uuid:='20000000-0000-4000-8000-000000000704';
 cfg uuid:='20000000-0000-4000-8000-000000000705';scfg uuid:='20000000-0000-4000-8000-000000000706';
 nda uuid:='20000000-0000-4000-8000-000000000707';fee uuid:='20000000-0000-4000-8000-000000000708';
 a uuid:='20000000-0000-4000-8000-000000000709';b uuid:='20000000-0000-4000-8000-000000000710';c uuid:='20000000-0000-4000-8000-000000000711';
 ne uuid:='20000000-0000-4000-8000-000000000712';fe uuid:='20000000-0000-4000-8000-000000000713';
 rel uuid:='20000000-0000-4000-8000-000000000201';cl uuid:='20000000-0000-4000-8000-000000000205';
 n timestamptz:='2026-02-01T12:00:00Z';s jsonb;ss jsonb;snap jsonb;ssnap jsonb;got jsonb;cmd text;
BEGIN
 INSERT INTO bito_portal_private.publications VALUES(p,o,'gepubliceerd',2,2),(sp,so,'gepubliceerd',2,2);
 INSERT INTO bito_portal_private.publication_versions VALUES(p,2,n-interval '2 days'),(sp,2,n-interval '2 days');
 INSERT INTO bito_portal_private.brokerage_role_drafts VALUES(o,1,'koper'),(so,1,'verkoper');
 s:=jsonb_build_object('schema','typed_v1','publicationId',p,'objectId',o,'roleRevision',1,'operatorRevision',1,'side','koper',
  'clauses',jsonb_build_array(jsonb_build_object('key','c03','releaseId',cl,'values',jsonb_build_object('document_scope','Fictieve documenten'))),
  'fee',jsonb_build_object('vereist',true,'percentageBp',200,'voor',ARRAY['bod'],'releaseId',rel,'values',
   jsonb_build_object('transaction_scope','Fictief object','buyer_work','Fictieve opdracht','fee_bp',200,'fee_basis','Fictieve koopsom','payment','Binnen 14 kalenderdagen na het passeren van de notariële leveringsakte, op basis van de factuur.')));
 ss:=jsonb_build_object('schema','typed_v1','publicationId',sp,'objectId',so,'roleRevision',1,'operatorRevision',1,'side','verkoper','clauses','[]'::jsonb,'fee','{"vereist":false}'::jsonb);
 snap:=bito_portal_private.review_compose_typed_terms(s,p,o,1,'koper',rel,n);
 ssnap:=bito_portal_private.review_compose_typed_terms(ss,sp,so,1,'verkoper',NULL,n);
 IF snap->>'fee' NOT LIKE '%2,00%' OR snap->>'nda' NOT LIKE '%Fictieve documenten%' OR jsonb_array_length(snap->'sources')<>2 OR ssnap->'fee' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'Composition mismatch'; END IF;
 INSERT INTO bito_portal_private.object_terms_config_reviews VALUES(cfg,p,1,snap,'Fictieve beoordelaar','test',n-interval '3 days'),(scfg,sp,1,ssnap,'Fictieve beoordelaar','test',n-interval '3 days');
 INSERT INTO bito_portal_private.object_terms_config_pins VALUES(p,2,cfg),(sp,2,scfg);
 INSERT INTO bito_portal_private.terms_release_pins VALUES(p,2,NULL,nda,fee,ARRAY['bod'],n-interval '2 days'),(sp,2,NULL,NULL,NULL,ARRAY[]::text[],n-interval '2 days');
 INSERT INTO bito_portal_private.terms_versions VALUES
 (nda,o,'object_nda',snap->>'nda',encode(sha256(convert_to(snap->>'nda','UTF8')),'hex'),n-interval '2 days',NULL),
 (fee,o,'buyer_fee',snap->>'fee',encode(sha256(convert_to(snap->>'fee','UTF8')),'hex'),n-interval '2 days',NULL);
 INSERT INTO bito_portal_private.object_fee_metadata VALUES(fee,200);
 INSERT INTO bito_portal_private.accounts VALUES(a,'goedgekeurd',b,c,n-interval '4 days');
 got:=bito_portal_private.review_assert_typed_terms_binding(p,2,o,1,'koper',rel,NULL,NULL,NULL,false,n);
 IF got->>'reviewId' IS DISTINCT FROM cfg::text OR got->'feeReceipt' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'Publication readiness mismatch'; END IF;
 PERFORM bito_portal_private.review_assert_typed_terms_binding(sp,2,so,1,'verkoper',NULL,NULL,NULL,NULL,false,n);
 cmd:=format('select bito_portal_private.review_assert_typed_terms_binding(%L,2,%L,1,%L,%L,%L,%L,%L,true,%L)',p,o,'koper',rel,a,b,c,n);
 PERFORM pg_temp.expect_failure(cmd,'exact_typed_receipt_required');
 INSERT INTO bito_portal_private.terms_evidence VALUES
 (ne,nda,encode(sha256(convert_to(snap->>'nda','UTF8')),'hex'),a,b,c,true,n-interval '1 hour',NULL,p,2,NULL),
 (fe,fee,encode(sha256(convert_to(snap->>'fee','UTF8')),'hex'),a,b,c,true,n-interval '1 hour',NULL,p,2,200);
 got:=bito_portal_private.review_assert_typed_terms_binding(p,2,o,1,'koper',rel,a,b,c,true,n);
 IF got->>'ndaReceipt' IS DISTINCT FROM ne::text OR got->>'feeReceipt' IS DISTINCT FROM fe::text THEN RAISE EXCEPTION 'Receipt mismatch';END IF;
 UPDATE bito_portal_private.terms_evidence SET receipt_publication_revision=1 WHERE id=ne;
 PERFORM pg_temp.expect_failure(cmd,'exact_typed_receipt_required');
 UPDATE bito_portal_private.terms_evidence SET receipt_publication_revision=2 WHERE id=ne;
 UPDATE bito_portal_private.accounts SET status='ingetrokken' WHERE id=a;
 PERFORM pg_temp.expect_failure(cmd,'typed_account_scope');
 UPDATE bito_portal_private.accounts SET status='goedgekeurd' WHERE id=a;
 INSERT INTO bito_portal_private.terms_evidence_withdrawals VALUES(fe);
 PERFORM pg_temp.expect_failure(cmd,'exact_typed_receipt_required');
 DELETE FROM bito_portal_private.terms_evidence_withdrawals WHERE evidence_id=fe;
 INSERT INTO bito_portal_private.terms_version_withdrawals VALUES(nda);
 PERFORM pg_temp.expect_failure(cmd,'typed_terms_version_mismatch');
 DELETE FROM bito_portal_private.terms_version_withdrawals WHERE version_id=nda;
 UPDATE bito_portal_private.object_fee_metadata SET basis_points=100 WHERE terms_id=fee;
 PERFORM pg_temp.expect_failure(cmd,'typed_terms_version_mismatch');
 UPDATE bito_portal_private.object_fee_metadata SET basis_points=200 WHERE terms_id=fee;
 UPDATE bito_portal_private.object_terms_config_reviews SET snapshot=jsonb_set(snap,'{fee}',to_jsonb('Vervangen tekst'::text)) WHERE id=cfg;
 PERFORM pg_temp.expect_failure(cmd,'typed_review_snapshot_mismatch');
 UPDATE bito_portal_private.object_terms_config_reviews SET snapshot=snap WHERE id=cfg;
 UPDATE bito_portal_private.object_terms_config_reviews SET snapshot=jsonb_set(snap,'{sources,0,renderedHash}',to_jsonb(repeat('0',64))) WHERE id=cfg;
 PERFORM pg_temp.expect_failure(cmd,'typed_review_snapshot_mismatch');
 UPDATE bito_portal_private.object_terms_config_reviews SET snapshot=snap WHERE id=cfg;
 UPDATE bito_portal_private.terms_versions SET terms='Vervangen tekst' WHERE id=nda;
 PERFORM pg_temp.expect_failure(cmd,'typed_terms_version_mismatch');
 UPDATE bito_portal_private.terms_versions SET terms=snap->>'nda' WHERE id=nda;
 INSERT INTO bito_portal_private.brokerage_role_drafts VALUES(o,2,'verkoper');
 PERFORM pg_temp.expect_failure(cmd,'typed_selection_scope');
 DELETE FROM bito_portal_private.brokerage_role_drafts WHERE object_id=o AND revision=2;
 UPDATE bito_portal_private.terms_release_pins SET buyer_fee_version=fee WHERE publication_id=sp;
 PERFORM pg_temp.expect_failure(format('select bito_portal_private.review_assert_typed_terms_binding(%L,2,%L,1,%L,NULL,NULL,NULL,NULL,false,%L)',sp,so,'verkoper',n),'unexpected_terms_pin');
 UPDATE bito_portal_private.terms_release_pins SET buyer_fee_version=NULL WHERE publication_id=sp;
 PERFORM pg_temp.expect_failure(format('select bito_portal_private.review_compose_typed_terms(%L::jsonb,%L,%L,1,%L,%L,%L)',jsonb_set(s,'{fee,values,payment}',to_jsonb('50/50'::text)),p,o,'koper',rel,n),'payment_variant_requires_review');
 PERFORM pg_temp.expect_failure(format('select bito_portal_private.review_compose_typed_terms(%L::jsonb,%L,%L,1,%L,%L,%L)',jsonb_set(s,'{fee,values,fee_bp}','100'),p,o,'koper',rel,n),'fee_percentage_mismatch');
 PERFORM pg_temp.expect_failure(format('select bito_portal_private.review_compose_typed_terms(%L::jsonb,%L,%L,1,%L,%L,%L)',jsonb_set(s,'{clauses}',(s->'clauses')||(s->'clauses')),p,o,'koper',rel,n),'invalid_typed_clause');
 PERFORM pg_temp.expect_failure(format('select bito_portal_private.review_compose_typed_terms(%L::jsonb,%L,%L,1,%L,%L,%L)',jsonb_set(s,'{clauses,0,releaseId}',to_jsonb(rel)),p,o,'koper',rel,n),'typed_clause_release_mismatch');
 PERFORM pg_temp.expect_failure(format('select bito_portal_private.review_compose_typed_terms(%L::jsonb,%L,%L,1,%L,%L,%L)',s,p,so,'koper',rel,n),'typed_selection_scope');
 IF (SELECT count(*) FROM bito_portal_private.terms_evidence)<>2 THEN RAISE EXCEPTION 'Unexpected evidence mutation';END IF;
END $test$;
CREATE ROLE bito_typed_binding_untrusted NOLOGIN;
DO $$ BEGIN
 IF has_function_privilege('bito_typed_binding_untrusted','bito_portal_private.review_compose_typed_terms(jsonb,uuid,uuid,integer,text,uuid,timestamptz)','EXECUTE') OR has_function_privilege('bito_typed_binding_untrusted','bito_portal_private.review_assert_typed_terms_binding(uuid,integer,uuid,integer,text,uuid,uuid,uuid,uuid,boolean,timestamptz)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected public grant';END IF;
END $$;
\echo 'PASS: typed shared publication terms, both brokerage sides, exact NDA and fee receipts, denial on changed or withdrawn evidence'
