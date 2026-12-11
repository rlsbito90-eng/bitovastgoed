-- Disposable CI only, inside savepoint. No live execution.
GRANT bito_portal_brokerage_write,bito_portal_brokerage_read TO current_user WITH ADMIN FALSE, INHERIT FALSE, SET TRUE GRANTED BY current_user;
SET LOCAL ROLE bito_portal_brokerage_write;
DO $test$
DECLARE a uuid:='00000000-0000-4000-8000-000000000001';u uuid:='00000000-0000-4000-8000-000000000002';o uuid:='00000000-0000-4000-8000-000000000010';p uuid:='00000000-0000-4000-8000-000000000022'; sid uuid; r jsonb;
payload jsonb:='{"status":"concept","basis_kind":"vast_bedrag","basis_cents":null,"basis_description":"Fictieve fee","rate_bp":null,"fixed_cents":2500000,"bito_share_bp":10000,"partner_allocations":[],"bid_id":null,"deal_id":null,"exact_terms":"Exact voorstel","evidence_reference":null,"change_reason":"Nieuw"}';
BEGIN
 BEGIN PERFORM bito_portal_private.review_brokerage_append(u,o,null,p,'verkoper',0,payload);RAISE EXCEPTION 'Nonadmin accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 r:=bito_portal_private.review_brokerage_append(a,o,null,p,'verkoper',0,payload);sid:=(r->>'streamId')::uuid;
 IF r->>'revision'<>'1' THEN RAISE EXCEPTION 'Concept failed';END IF;
 r:=bito_portal_private.review_brokerage_append(a,o,sid,p,'verkoper',1,payload||'{"status":"voorgesteld"}');
 IF r->>'revision'<>'2' THEN RAISE EXCEPTION 'Proposal failed';END IF;
 BEGIN PERFORM bito_portal_private.review_brokerage_append(a,o,sid,p,'verkoper',2,payload||'{"status":"akkoord_gecontroleerd","evidence_reference":"fictief"}');RAISE EXCEPTION 'Legal acceptance bypass';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_brokerage_append(a,o,sid,p,'verkoper',2,payload||'{"status":"ingetrokken"}');RAISE EXCEPTION 'Withdrawal bypass';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_brokerage_append(a,o,sid,p,'verkoper',2,payload||'{"status":"voorgesteld","evidence_reference":"fictief"}');RAISE EXCEPTION 'Evidence bypass';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_brokerage_append(a,o,sid,p,'verkoper',1,payload);RAISE EXCEPTION 'Stale write accepted';EXCEPTION WHEN serialization_failure THEN NULL;END;
 BEGIN PERFORM bito_portal_private.review_brokerage_list(a,o,null);RAISE EXCEPTION 'Writer can read';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM set_config('review.brokerage_draft_stream',sid::text,true);
END $test$;
RESET ROLE;
SET LOCAL ROLE bito_portal_brokerage_read;
DO $test$
DECLARE a uuid:='00000000-0000-4000-8000-000000000001';o uuid:='00000000-0000-4000-8000-000000000010';sid uuid:=current_setting('review.brokerage_draft_stream')::uuid; h jsonb;
BEGIN
 h:=bito_portal_private.review_brokerage_history(a,o,sid,null);
 IF jsonb_array_length(h)<>2 OR h->0->>'status'<>'voorgesteld' OR h->1->>'status'<>'concept' THEN RAISE EXCEPTION 'Draft-only history mismatch';END IF;
 BEGIN PERFORM bito_portal_private.review_brokerage_append(a,o,sid,null,'verkoper',2,'{}');RAISE EXCEPTION 'Reader can append';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $test$;
RESET ROLE;
SELECT 'BROKERAGE_DIRECT_TRANSPORT_DRAFT_ONLY_PASS' AS result;
