-- DISPOSABLE review only. Actual object receipt command and outer identity
-- wrapper, with production-derived SELECT and column-level INSERT scope.
-- Existing identity/eligibility and release-lock functions are fixture models.
DO $guard$ BEGIN
 IF current_database()<>'typed_render_review' OR current_user<>session_user OR to_regclass('bito_portal_private.fixture_role_refs') IS NULL
 THEN RAISE EXCEPTION 'Disposable restricted receipt fixture required';END IF;
END $guard$;
CREATE ROLE typed_review_terms_executor NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
CREATE ROLE typed_review_release_locker NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
GRANT USAGE ON SCHEMA bito_portal_private TO typed_review_terms_executor,typed_review_release_locker;
GRANT SELECT ON bito_portal_private.accounts TO typed_review_terms_executor;
CREATE POLICY restricted_terms_read ON bito_portal_private.accounts FOR SELECT TO typed_review_terms_executor USING(true);
GRANT SELECT ON bito_portal_private.publications TO typed_review_terms_executor;
CREATE POLICY restricted_terms_read ON bito_portal_private.publications FOR SELECT TO typed_review_terms_executor USING(true);
GRANT SELECT ON bito_portal_private.publication_versions TO typed_review_terms_executor;
CREATE POLICY restricted_terms_read ON bito_portal_private.publication_versions FOR SELECT TO typed_review_terms_executor USING(true);
GRANT SELECT ON bito_portal_private.terms_release_pins TO typed_review_terms_executor;
CREATE POLICY restricted_terms_read ON bito_portal_private.terms_release_pins FOR SELECT TO typed_review_terms_executor USING(true);
GRANT SELECT ON bito_portal_private.terms_versions TO typed_review_terms_executor;
CREATE POLICY restricted_terms_read ON bito_portal_private.terms_versions FOR SELECT TO typed_review_terms_executor USING(true);
GRANT SELECT ON bito_portal_private.terms_evidence TO typed_review_terms_executor;
CREATE POLICY restricted_terms_read ON bito_portal_private.terms_evidence FOR SELECT TO typed_review_terms_executor USING(true);
GRANT SELECT ON bito_portal_private.terms_version_withdrawals TO typed_review_terms_executor;
CREATE POLICY restricted_terms_read ON bito_portal_private.terms_version_withdrawals FOR SELECT TO typed_review_terms_executor USING(true);
GRANT SELECT ON bito_portal_private.terms_evidence_withdrawals TO typed_review_terms_executor;
CREATE POLICY restricted_terms_read ON bito_portal_private.terms_evidence_withdrawals FOR SELECT TO typed_review_terms_executor USING(true);
GRANT SELECT ON bito_portal_private.object_fee_metadata TO typed_review_terms_executor;
CREATE POLICY restricted_terms_read ON bito_portal_private.object_fee_metadata FOR SELECT TO typed_review_terms_executor USING(true);
GRANT INSERT(version_id,terms_hash,account_id,relation_id,contact_id,authority_attested,valid_until,receipt_publication_id,receipt_publication_revision,receipt_title,receipt_region,receipt_fee_bp) ON bito_portal_private.terms_evidence TO typed_review_terms_executor;
CREATE POLICY restricted_terms_insert ON bito_portal_private.terms_evidence FOR INSERT TO typed_review_terms_executor WITH CHECK(authority_attested);
-- Release lock uses a distinct restricted owner rather than upgrading caller
-- rights. This mirrors the boundary, not the complete production lock body.
GRANT SELECT ON bito_portal_private.publications TO typed_review_release_locker;
GRANT UPDATE(status) ON bito_portal_private.publications TO typed_review_release_locker;
CREATE POLICY restricted_locker_read ON bito_portal_private.publications FOR SELECT TO typed_review_release_locker USING(true);
CREATE POLICY restricted_locker_update ON bito_portal_private.publications FOR UPDATE TO typed_review_release_locker USING(true) WITH CHECK(true);
GRANT CREATE ON SCHEMA bito_portal_private TO typed_review_release_locker,typed_review_terms_executor,typed_review_validator;
ALTER FUNCTION bito_portal_private.lock_current_release(uuid,integer) SECURITY DEFINER;
ALTER FUNCTION bito_portal_private.lock_current_release(uuid,integer) SET search_path TO pg_catalog;
ALTER FUNCTION bito_portal_private.lock_current_release(uuid,integer) OWNER TO typed_review_release_locker;
-- Only the isolated synthetic platform predicate needs this fixture access;
-- do not grant production terms executor raw activation table access.
ALTER FUNCTION bito_portal_private.runtime_platform_nda(text,text,jsonb) SECURITY DEFINER;
ALTER FUNCTION bito_portal_private.runtime_platform_nda(text,text,jsonb) SET search_path TO pg_catalog;
ALTER FUNCTION bito_portal_private.review_typed_receipt_context(uuid,integer,uuid,uuid,uuid,uuid,text,uuid) SECURITY DEFINER;
ALTER FUNCTION bito_portal_private.review_typed_receipt_context(uuid,integer,uuid,uuid,uuid,uuid,text,uuid) OWNER TO typed_review_validator;
ALTER FUNCTION bito_portal_private.runtime_v1_terms(text,text,text,text,jsonb) OWNER TO typed_review_terms_executor;
REVOKE CREATE ON SCHEMA bito_portal_private FROM typed_review_release_locker,typed_review_terms_executor,typed_review_validator;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_receipt_context(uuid,integer,uuid,uuid,uuid,uuid,text,uuid),bito_portal_private.runtime_v1_terms(text,text,text,text,jsonb),bito_portal_private.runtime_object_terms(text,text,jsonb),bito_portal_private.runtime_live_access(text,text,text),bito_portal_private.eligible_offers_internal(text,text,uuid,uuid,integer),bito_portal_private.runtime_platform_nda(text,text,jsonb),bito_portal_private.current_object_terms(uuid,uuid,uuid,uuid),bito_portal_private.review_typed_source_gate(),bito_portal_private.lock_current_release(uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_receipt_context(uuid,integer,uuid,uuid,uuid,uuid,text,uuid),bito_portal_private.runtime_object_terms(text,text,jsonb),bito_portal_private.runtime_live_access(text,text,text),bito_portal_private.eligible_offers_internal(text,text,uuid,uuid,integer),bito_portal_private.runtime_platform_nda(text,text,jsonb),bito_portal_private.current_object_terms(uuid,uuid,uuid,uuid),bito_portal_private.review_typed_source_gate(),bito_portal_private.lock_current_release(uuid,integer) TO typed_review_terms_executor;
CREATE ROLE typed_review_terms_caller NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
GRANT USAGE ON SCHEMA bito_portal_private TO typed_review_terms_caller;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_v1_terms(text,text,text,text,jsonb) TO typed_review_terms_caller;
DO $acl$ DECLARE t text; a record;BEGIN
 FOREACH t IN ARRAY ARRAY['bito_portal_private.accounts','bito_portal_private.publications','bito_portal_private.publication_versions','bito_portal_private.terms_release_pins','bito_portal_private.terms_versions','bito_portal_private.terms_evidence','bito_portal_private.terms_version_withdrawals','bito_portal_private.terms_evidence_withdrawals','bito_portal_private.object_fee_metadata'] LOOP
 IF NOT has_table_privilege('typed_review_terms_executor',t,'SELECT') OR has_table_privilege('typed_review_terms_executor',t,'INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN')
 OR has_table_privilege('typed_review_terms_caller',t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN') OR has_any_column_privilege('typed_review_terms_caller',t,'SELECT,INSERT,UPDATE')
 THEN RAISE EXCEPTION 'Unexpected terms route ACL: %',t;END IF;
 END LOOP;
 FOR a IN SELECT attname,attnum FROM pg_attribute WHERE attrelid='bito_portal_private.terms_evidence'::regclass AND attnum>0 AND NOT attisdropped LOOP
 IF has_column_privilege('typed_review_terms_executor','bito_portal_private.terms_evidence',a.attnum,'INSERT') IS DISTINCT FROM (a.attname=ANY(ARRAY['version_id','terms_hash','account_id','relation_id','contact_id','authority_attested','valid_until','receipt_publication_id','receipt_publication_revision','receipt_title','receipt_region','receipt_fee_bp']))
 THEN RAISE EXCEPTION 'Unexpected terms receipt INSERT column: %',a.attname;END IF;END LOOP;
 IF has_table_privilege('typed_review_terms_executor','bito_portal_private.agreement_template_versions','SELECT')
 OR has_function_privilege('typed_review_terms_executor','bito_portal_private.review_render_released_template(uuid,integer,jsonb)','EXECUTE')
 OR has_function_privilege('typed_review_terms_caller','bito_portal_private.review_typed_receipt_context(uuid,integer,uuid,uuid,uuid,uuid,text,uuid)','EXECUTE')
 OR has_function_privilege('typed_review_terms_caller','bito_portal_private.runtime_object_terms(text,text,jsonb)','EXECUTE')
 OR has_function_privilege('typed_review_untrusted','bito_portal_private.runtime_v1_terms(text,text,text,text,jsonb)','EXECUTE')
 OR pg_has_role('typed_review_terms_caller','typed_review_terms_executor','MEMBER')
 OR pg_has_role('typed_review_terms_executor','typed_review_validator','MEMBER')
 OR has_schema_privilege('typed_review_terms_executor','bito_portal_private','CREATE')
 THEN RAISE EXCEPTION 'Unexpected terms validation boundary';END IF;
END $acl$;
SAVEPOINT restricted_receipt_fresh;
DELETE FROM bito_portal_private.terms_evidence WHERE receipt_publication_id='20000000-0000-4000-8000-000000000701' AND receipt_publication_revision=5;
SET LOCAL ROLE typed_review_terms_caller;
DO $test$ DECLARE k text; v jsonb; accepted jsonb; again jsonb; cmd jsonb;
BEGIN
 FOREACH k IN ARRAY ARRAY['object_nda','buyer_fee'] LOOP
 v:=bito_portal_private.runtime_v1_terms('fixture-issuer','fixture-subject','fixture@example.invalid','object',jsonb_build_object('actie','lezen','soort',k,'id','20000000-0000-4000-8000-000000000701','revision',5));
 IF v->>'status' IS DISTINCT FROM 'akkoord_verplicht' THEN RAISE EXCEPTION 'Fresh receipt required';END IF;
 cmd:=jsonb_build_object('actie','bevestigen','soort',k,'id','20000000-0000-4000-8000-000000000701','revision',5,'versie',v->>'versie','hash',v->>'hash','bevoegd',true,'akkoord',true);
 BEGIN PERFORM bito_portal_private.runtime_v1_terms('fixture-issuer','fixture-subject','fixture@example.invalid','object',jsonb_set(cmd,'{hash}',to_jsonb(repeat('0',64))));
 RAISE EXCEPTION 'Invalid hash accepted';EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'terms_revision_conflict' THEN RAISE;END IF;END;
 accepted:=bito_portal_private.runtime_v1_terms('fixture-issuer','fixture-subject','fixture@example.invalid','object',cmd);
 again:=bito_portal_private.runtime_v1_terms('fixture-issuer','fixture-subject','fixture@example.invalid','object',cmd);
 IF accepted->>'status' IS DISTINCT FROM 'geaccepteerd' OR accepted->>'bewijs' IS NULL OR accepted->>'bewijs' IS DISTINCT FROM again->>'bewijs' THEN RAISE EXCEPTION 'Restricted receipt replay mismatch';END IF;
 END LOOP;
 BEGIN PERFORM bito_portal_private.runtime_v1_terms('fixture-issuer','fixture-subject','wrong@example.invalid','object',jsonb_build_object('actie','lezen','soort','object_nda','id','20000000-0000-4000-8000-000000000701','revision',5));
 RAISE EXCEPTION 'Wrong identity accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'terms_not_available' THEN RAISE;END IF;END;
END $test$;
RESET ROLE;
DO $check$ BEGIN IF (SELECT count(*) FROM bito_portal_private.terms_evidence WHERE receipt_publication_id='20000000-0000-4000-8000-000000000701' AND receipt_publication_revision=5)<>2 THEN RAISE EXCEPTION 'Unexpected restricted receipt row count';END IF;END $check$;
ROLLBACK TO SAVEPOINT restricted_receipt_fresh;
RELEASE SAVEPOINT restricted_receipt_fresh;
\echo 'PASS: production-derived receipt column privileges, restricted command owner, exact new receipts, identity denial and replay'
