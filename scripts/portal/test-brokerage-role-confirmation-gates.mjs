import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const fixture=readFileSync(new URL('./test-brokerage-role-evidence-schema.sql',import.meta.url),'utf8');
const anchor='DO $tests$';
assert.ok(fixture.includes(anchor));
const prefix=fixture.slice(0,fixture.indexOf(anchor)).replaceAll('\\ir ','\\i scripts/portal/');
let input=prefix+`
-- Minimal source schema; actual production table shape and write paths remain separate.
ALTER TABLE bito_portal_private.agreement_document_releases ADD COLUMN official_version integer NOT NULL DEFAULT 1;
UPDATE bito_portal_private.agreement_template_versions SET template_key='buyer_fee_nl' WHERE kind='buyer_fee';
UPDATE bito_portal_private.agreement_document_releases SET template_key='buyer_fee_nl' WHERE template_key='buyer_fee';
CREATE TABLE bito_portal_private.brokerage_streams(id uuid PRIMARY KEY,object_id uuid NOT NULL,payer_id uuid NOT NULL,payer_side text NOT NULL);
CREATE TABLE bito_portal_private.brokerage_revisions(stream_id uuid NOT NULL REFERENCES bito_portal_private.brokerage_streams(id),revision integer NOT NULL,status text NOT NULL,PRIMARY KEY(stream_id,revision));
CREATE TABLE bito_portal_private.seller_permissions(id uuid PRIMARY KEY,object_id uuid NOT NULL,party_id uuid NOT NULL,channel text NOT NULL,confirmed_at timestamptz NOT NULL,expires_at timestamptz,revoked_at timestamptz);
CREATE TABLE bito_portal_private.exclusive_mandates(id uuid PRIMARY KEY,object_id uuid NOT NULL,permission_id uuid NOT NULL REFERENCES bito_portal_private.seller_permissions(id),party_id uuid NOT NULL,scope text NOT NULL,terms text NOT NULL,terms_hash text NOT NULL,agreed_at timestamptz NOT NULL,publish_by timestamptz NOT NULL,start_mode text NOT NULL,duration_days integer NOT NULL,contract_start_at timestamptz,first_release_at timestamptz,ends_at timestamptz,revoked_at timestamptz);
\\i scripts/portal/review-brokerage-role-confirmation-gates.sql
CREATE TABLE bito_portal_private.fixture_publications(object_id uuid PRIMARY KEY);
CREATE TABLE bito_portal_private.fixture_bids(object_id uuid,buyer_id uuid,PRIMARY KEY(object_id,buyer_id));
-- Stand-in write commands, not the existing production publication/bid APIs.
CREATE FUNCTION bito_portal_private.fixture_action(o uuid,b uuid) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
BEGIN
 PERFORM bito_portal_private.review_role_assert_action(o,b,CASE WHEN b IS NULL THEN 'publication' ELSE 'bid' END);
 IF b IS NULL THEN INSERT INTO bito_portal_private.fixture_publications VALUES(o);
 ELSE INSERT INTO bito_portal_private.fixture_bids VALUES(o,b); END IF;
END $fn$;
DO $tests$
DECLARE a uuid:='20000000-0000-4000-8000-000000000001'; sess uuid:='20000000-0000-4000-8000-000000000091'; expired uuid:='20000000-0000-4000-8000-000000000092';
 o uuid:='20000000-0000-4000-8000-000000000006'; ob uuid:='20000000-0000-4000-8000-000000000007';
 seller uuid:='20000000-0000-4000-8000-000000000003'; buyer uuid:='20000000-0000-4000-8000-000000000004'; bs uuid:='20000000-0000-4000-8000-000000000005';
 r record; proof uuid; inv jsonb; eid uuid;
BEGIN
 FOR r IN SELECT * FROM (VALUES
 (o,seller,'seller_choice',101,201),(o,seller,'publication_permission',101,202),(o,seller,'seller_engagement',102,203),(o,seller,'seller_fee',103,204),
 (ob,bs,'seller_choice',101,205),(ob,bs,'publication_permission',101,206)
 ) x(obj,party,kind,doc,num) LOOP
  proof:=('20000000-0000-4000-8000-'||lpad(r.num::text,12,'0'))::uuid;
  INSERT INTO bito_portal_private.brokerage_role_evidence(id,object_id,role_revision,party_id,kind,release_id,snapshot_id,body_hash,artifact_id,artifact_hash,agreed_at,registered_by)
  SELECT proof,r.obj,1,r.party,r.kind,d.id,v.id,v.body_hash,proof,repeat('a',64),clock_timestamp()-interval '1 day',a
  FROM bito_portal_private.agreement_document_releases d JOIN bito_portal_private.agreement_template_versions v ON v.id=d.snapshot_id WHERE v.id=('20000000-0000-4000-8000-'||lpad(r.doc::text,12,'0'))::uuid;
  INSERT INTO bito_portal_private.brokerage_role_evidence_reviews(evidence_id,decision,review_note,reviewed_by) VALUES(proof,'verified','Fictief bewijs',a);
 END LOOP;
 FOR r IN SELECT * FROM (VALUES(o,seller,801,811),(ob,bs,802,812)) x(obj,party,pn,mn) LOOP
  INSERT INTO bito_portal_private.seller_permissions(id,object_id,party_id,channel,confirmed_at)
  VALUES(('20000000-0000-4000-8000-'||lpad(r.pn::text,12,'0'))::uuid,r.obj,r.party,'overeenkomst',clock_timestamp()-interval '1 day');
  INSERT INTO bito_portal_private.exclusive_mandates(id,object_id,permission_id,party_id,scope,terms,terms_hash,agreed_at,publish_by,start_mode,duration_days)
  VALUES(('20000000-0000-4000-8000-'||lpad(r.mn::text,12,'0'))::uuid,r.obj,('20000000-0000-4000-8000-'||lpad(r.pn::text,12,'0'))::uuid,r.party,'publicatie','Fictief publicatiemandaat zonder verkoopbemiddeling',encode(sha256(convert_to('Fictief publicatiemandaat zonder verkoopbemiddeling','UTF8')),'hex'),clock_timestamp()-interval '1 day',clock_timestamp()+interval '10 days','publicatie',45);
 END LOOP;
 FOR r IN SELECT * FROM (VALUES(o,seller,'verkoper',401),(ob,bs,'koper',402)) x(obj,party,side,num) LOOP
  inv:=bito_portal_private.review_role_obligation_inventory(r.obj);
  INSERT INTO bito_portal_private.brokerage_role_conflict_reviews(id,object_id,role_revision,seller_id,side,obligation_inventory,obligation_fingerprint,review_note,reviewed_by)
  VALUES(('20000000-0000-4000-8000-'||lpad(r.num::text,12,'0'))::uuid,r.obj,1,r.party,r.side,inv,encode(sha256(convert_to(inv::text,'UTF8')),'hex'),'Fictieve controle',a);
 END LOOP;
 -- Even a reviewed inventory and publicatie scope do not imply consent to classify the mandate.
 BEGIN PERFORM bito_portal_private.review_role_confirm(a,sess,o,1,'20000000-0000-4000-8000-000000000501'); RAISE EXCEPTION 'Unclassified mandate allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO bito_portal_private.brokerage_role_mandate_bindings(conflict_review_id,mandate_id,seller_permission_id,permission_evidence_id,classification,review_note,reviewed_by)
 VALUES('20000000-0000-4000-8000-000000000401','20000000-0000-4000-8000-000000000811','20000000-0000-4000-8000-000000000801','20000000-0000-4000-8000-000000000202','publication_only','Fictieve expliciete classificatie',a),
 ('20000000-0000-4000-8000-000000000402','20000000-0000-4000-8000-000000000812','20000000-0000-4000-8000-000000000802','20000000-0000-4000-8000-000000000206','publication_only','Fictieve expliciete classificatie',a);
 BEGIN PERFORM bito_portal_private.fixture_action(o,NULL); RAISE EXCEPTION 'Unconfirmed publication allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM bito_portal_private.review_role_confirm(a,expired,o,1,'20000000-0000-4000-8000-000000000501'); RAISE EXCEPTION 'Expired session allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM bito_portal_private.review_role_confirm(a,sess,o,1,'20000000-0000-4000-8000-000000000501');
 PERFORM bito_portal_private.fixture_action(o,NULL);
 -- Simulate only the legitimate, deterministic first-publication lifecycle update.
 UPDATE bito_portal_private.exclusive_mandates SET first_release_at=now(),ends_at=((now() at time zone 'Europe/Amsterdam')+make_interval(days=>duration_days)) at time zone 'Europe/Amsterdam' WHERE object_id=o;
 PERFORM bito_portal_private.review_role_assert_action(o,NULL,'publication');
 BEGIN
  UPDATE bito_portal_private.exclusive_mandates SET ends_at=ends_at+interval '1 day' WHERE object_id=o;
  PERFORM bito_portal_private.review_role_assert_action(o,NULL,'publication'); RAISE EXCEPTION 'Arbitrary expiry extension allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE bito_portal_private.seller_permissions SET revoked_at=clock_timestamp() WHERE object_id=o;
  PERFORM bito_portal_private.review_role_assert_action(o,NULL,'publication'); RAISE EXCEPTION 'Revoked seller permission allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE bito_portal_private.exclusive_mandates SET scope='volledig' WHERE object_id=o;
  PERFORM bito_portal_private.review_role_assert_action(o,NULL,'publication'); RAISE EXCEPTION 'Unclassified full mandate allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE bito_portal_private.brokerage_role_mandate_bindings SET review_note='Andere tekst'; RAISE EXCEPTION 'Binding overwritten'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM bito_portal_private.fixture_action(o,buyer);
 BEGIN PERFORM bito_portal_private.fixture_action(o,seller); RAISE EXCEPTION 'Seller bid allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM bito_portal_private.review_role_confirm(a,sess,ob,1,'20000000-0000-4000-8000-000000000502');
 PERFORM bito_portal_private.fixture_action(ob,NULL);
 BEGIN PERFORM bito_portal_private.fixture_action(ob,buyer); RAISE EXCEPTION 'Buyer fee bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 FOR r IN SELECT * FROM (VALUES('buyer_engagement',207),('buyer_fee',208)) x(kind,num) LOOP
  proof:=('20000000-0000-4000-8000-'||lpad(r.num::text,12,'0'))::uuid;
  INSERT INTO bito_portal_private.brokerage_role_evidence(id,object_id,role_revision,party_id,kind,release_id,snapshot_id,body_hash,artifact_id,artifact_hash,agreed_at,registered_by)
  SELECT proof,ob,1,buyer,r.kind,d.id,v.id,v.body_hash,proof,repeat('b',64),clock_timestamp()-interval '1 day',a
  FROM bito_portal_private.agreement_document_releases d JOIN bito_portal_private.agreement_template_versions v ON v.id=d.snapshot_id WHERE v.kind='buyer_fee';
  INSERT INTO bito_portal_private.brokerage_role_evidence_reviews(evidence_id,decision,review_note,reviewed_by) VALUES(proof,'verified','Fictief bewijs',a);
 END LOOP;
 PERFORM bito_portal_private.fixture_action(ob,buyer);
 BEGIN PERFORM bito_portal_private.fixture_action(ob,seller); RAISE EXCEPTION 'Wrong buyer allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO bito_portal_private.brokerage_role_evidence_withdrawals(evidence_id,reason,withdrawn_by) VALUES('20000000-0000-4000-8000-000000000208','Fictieve intrekking',a);
 BEGIN PERFORM bito_portal_private.review_role_assert_action(ob,buyer,'bid'); RAISE EXCEPTION 'Withdrawn fee allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO bito_portal_private.brokerage_streams VALUES('20000000-0000-4000-8000-000000000601',o,buyer,'koper');
 INSERT INTO bito_portal_private.brokerage_revisions VALUES('20000000-0000-4000-8000-000000000601',1,'voorgesteld');
 BEGIN PERFORM bito_portal_private.review_role_assert_action(o,NULL,'publication'); RAISE EXCEPTION 'Changed obligations allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 inv:=bito_portal_private.review_role_obligation_inventory(o);
 INSERT INTO bito_portal_private.brokerage_role_conflict_reviews(id,object_id,role_revision,seller_id,side,obligation_inventory,obligation_fingerprint,review_note,reviewed_by) VALUES('20000000-0000-4000-8000-000000000403',o,1,seller,'verkoper',inv,encode(sha256(convert_to(inv::text,'UTF8')),'hex'),'Fictieve nieuwe controle',a);
 INSERT INTO bito_portal_private.brokerage_role_mandate_bindings(conflict_review_id,mandate_id,seller_permission_id,permission_evidence_id,classification,review_note,reviewed_by)
 VALUES('20000000-0000-4000-8000-000000000403','20000000-0000-4000-8000-000000000811','20000000-0000-4000-8000-000000000801','20000000-0000-4000-8000-000000000202','publication_only','Fictieve nieuwe classificatie',a);
 BEGIN PERFORM bito_portal_private.review_role_confirm(a,sess,o,1,'20000000-0000-4000-8000-000000000503'); RAISE EXCEPTION 'Opposite fee allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE bito_portal_private.brokerage_role_confirmations SET side='koper'; RAISE EXCEPTION 'History updated'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM bito_portal_private.brokerage_role_confirmations; RAISE EXCEPTION 'History deleted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT count(*) FROM bito_portal_private.brokerage_role_confirmations)<>2 OR (SELECT count(*) FROM bito_portal_private.fixture_publications)<>2 OR (SELECT count(*) FROM bito_portal_private.fixture_bids)<>2 THEN RAISE EXCEPTION 'Unexpected action persistence'; END IF;
END $tests$;
\\i scripts/portal/test-brokerage-role-confirmation-gates-fee-binding.sql
\\i scripts/portal/test-brokerage-role-confirmation-gates-runtime.sql
RESET SESSION AUTHORIZATION;
\\i scripts/portal/test-brokerage-role-confirmation-gates-restricted-proof.sql
DO $acl$
DECLARE role_name text; sig text;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role','bito_portal_brokerage_read','bito_portal_brokerage_write','bito_role_session_read_exec','bito_role_session_write_exec','bito_role_session_read','bito_role_session_write'] LOOP
  IF has_table_privilege(role_name,'bito_portal_private.brokerage_role_confirmations','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_table_privilege(role_name,'bito_portal_private.brokerage_role_mandate_bindings','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'Confirmation ACL leak'; END IF;
  FOREACH sig IN ARRAY ARRAY['review_role_confirm(uuid,uuid,uuid,integer,uuid)','review_role_assert_action(uuid,uuid,text)','review_role_required_refs(uuid,timestamptz)','review_role_obligation_inventory(uuid)','review_role_current_proof(uuid,integer,uuid,text,uuid,timestamptz)','review_role_confirmation_immutable()','review_role_bound_publication_permission(uuid,uuid,uuid,timestamptz)','review_role_fee_binding(uuid,integer,uuid,text,uuid,uuid,uuid,uuid,boolean,timestamptz)','review_role_lock_sources()','review_role_runtime_publication(uuid,integer,uuid,uuid,boolean)','review_role_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid)','runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[])','runtime_bid_api(text,text,jsonb)','runtime_v1_internal_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,integer,uuid[],uuid[])'] LOOP
   IF has_function_privilege(role_name,'bito_portal_private.'||sig,'EXECUTE') THEN RAISE EXCEPTION 'Confirmation function ACL leak'; END IF;
  END LOOP;
 END LOOP;
END $acl$;
ROLLBACK;
DO $post$ BEGIN IF to_regnamespace('bito_portal_private') IS NOT NULL THEN RAISE EXCEPTION 'Fixture rollback failed'; END IF; END $post$;
SELECT 'ROLE_CONFIRMATION_GATES_DISPOSABLE_PASS' AS result;
`;
// Only a dedicated last CI step on the local disposable service may retain
// the synthetic fixture for cross-session tests. Normal rehearsal still rolls back.
const concurrent=process.argv.includes('--concurrency');
if(concurrent){
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(process.env.PGHOST,'127.0.0.1');
 assert.equal(process.env.PGDATABASE,'portal_ci');
 const tail=input.lastIndexOf('ROLLBACK;');
 assert.ok(tail>0);
 input=input.slice(0,tail)+"COMMIT;\nSELECT 'ROLE_CONFIRMATION_GATES_DISPOSABLE_PASS' AS result;\n";
}
const r=spawnSync('psql',['-X','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8',maxBuffer:4*1024*1024});
process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??'');
assert.equal(r.status,0);assert.match(r.stdout,/ROLE_CONFIRMATION_GATES_DISPOSABLE_PASS/);assert.match(r.stdout,/EXACT_FEE_BINDING_DISPOSABLE_PASS/);assert.match(r.stdout,/EXACT_RUNTIME_COMMANDS_DISPOSABLE_PASS/);assert.match(r.stdout,/RESTRICTED_REAL_ROLE_PROOF_DISPOSABLE_PASS/);

if(concurrent){const {testConcurrency}=await import('./test-brokerage-role-confirmation-gates-concurrency.mjs');await testConcurrency();}
