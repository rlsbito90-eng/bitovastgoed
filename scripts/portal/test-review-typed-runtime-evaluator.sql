-- DISPOSABLE TEST ONLY. Runs inside the existing renderer fixture transaction.
-- Exercises the exact typed validation bodies with a dedicated no-login owner.
-- Synthetic role/mandate assertions are NOT a substitute for production ACL tests.
DO $guard$ BEGIN
 IF current_database()<>'typed_render_review' OR current_user<>session_user
 OR to_regclass('bito_portal_private.fixture_role_refs') IS NULL
 THEN RAISE EXCEPTION 'Disposable evaluator fixture required';END IF;
END $guard$;
CREATE ROLE typed_review_validator NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE typed_review_pub NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
CREATE ROLE typed_review_bid NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
CREATE ROLE typed_review_untrusted NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
GRANT USAGE ON SCHEMA bito_portal_private TO typed_review_validator,typed_review_pub,typed_review_bid,typed_review_untrusted;
-- This isolated owner reads a fixed allowlist, never writes. Caller roles receive
-- no source access. RLS remains active, including on the evaluator's sources.
ALTER TABLE bito_portal_private.fixture_role_refs ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.fixture_role_refs FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.fixture_role_refs FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.fixture_role_refs TO typed_review_validator;
ALTER TABLE bito_portal_private.publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.publications FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.publications FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.publications TO typed_review_validator;
ALTER TABLE bito_portal_private.publication_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.publication_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.publication_versions FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.publication_versions TO typed_review_validator;
ALTER TABLE bito_portal_private.exclusive_release_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.exclusive_release_pins FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.exclusive_release_pins FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.exclusive_release_pins TO typed_review_validator;
ALTER TABLE bito_portal_private.brokerage_role_mandate_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.brokerage_role_mandate_bindings FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.brokerage_role_mandate_bindings FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_mandate_bindings TO typed_review_validator;
ALTER TABLE bito_portal_private.operator_profile_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.operator_profile_revisions FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.operator_profile_revisions FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.operator_profile_revisions TO typed_review_validator;
ALTER TABLE bito_portal_private.brokerage_role_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.brokerage_role_drafts FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.brokerage_role_drafts FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_drafts TO typed_review_validator;
ALTER TABLE bito_portal_private.agreement_document_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.agreement_document_releases FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.agreement_document_releases FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.agreement_document_releases TO typed_review_validator;
ALTER TABLE bito_portal_private.agreement_template_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.agreement_template_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.agreement_template_versions FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.agreement_template_versions TO typed_review_validator;
ALTER TABLE bito_portal_private.agreement_template_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.agreement_template_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.agreement_template_reviews FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.agreement_template_reviews TO typed_review_validator;
ALTER TABLE bito_portal_private.terms_release_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.terms_release_pins FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.terms_release_pins FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.terms_release_pins TO typed_review_validator;
ALTER TABLE bito_portal_private.object_terms_config_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.object_terms_config_pins FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.object_terms_config_pins FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.object_terms_config_pins TO typed_review_validator;
ALTER TABLE bito_portal_private.object_terms_config_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.object_terms_config_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.object_terms_config_reviews FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.object_terms_config_reviews TO typed_review_validator;
ALTER TABLE bito_portal_private.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.accounts FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.accounts TO typed_review_validator;
ALTER TABLE bito_portal_private.terms_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.terms_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.terms_versions FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.terms_versions TO typed_review_validator;
ALTER TABLE bito_portal_private.terms_version_withdrawals ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.terms_version_withdrawals FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.terms_version_withdrawals FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.terms_version_withdrawals TO typed_review_validator;
ALTER TABLE bito_portal_private.object_fee_metadata ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.object_fee_metadata FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.object_fee_metadata FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.object_fee_metadata TO typed_review_validator;
ALTER TABLE bito_portal_private.terms_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.terms_evidence FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.terms_evidence FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.terms_evidence TO typed_review_validator;
ALTER TABLE bito_portal_private.terms_evidence_withdrawals ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.terms_evidence_withdrawals FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluator_read ON bito_portal_private.terms_evidence_withdrawals FOR SELECT TO typed_review_validator USING(true);
GRANT SELECT ON bito_portal_private.terms_evidence_withdrawals TO typed_review_validator;
REVOKE ALL ON FUNCTION bito_portal_private.review_role_required_refs(uuid,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_role_required_refs(uuid,timestamptz) TO typed_review_validator;
REVOKE ALL ON FUNCTION bito_portal_private.review_role_assert_action(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_role_assert_action(uuid,uuid,text) TO typed_review_validator;
REVOKE ALL ON FUNCTION bito_portal_private.review_role_bound_publication_permission(uuid,uuid,uuid,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_role_bound_publication_permission(uuid,uuid,uuid,timestamptz) TO typed_review_validator;
REVOKE ALL ON FUNCTION bito_portal_private.operator_fields_valid(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bito_portal_private.operator_fields_valid(jsonb) TO typed_review_validator;
REVOKE ALL ON FUNCTION bito_portal_private.review_render_released_template(uuid,integer,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_render_released_template(uuid,integer,jsonb) TO typed_review_validator;
REVOKE ALL ON FUNCTION bito_portal_private.review_compose_typed_terms(jsonb,uuid,uuid,integer,text,uuid,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_compose_typed_terms(jsonb,uuid,uuid,integer,text,uuid,timestamptz) TO typed_review_validator;
REVOKE ALL ON FUNCTION bito_portal_private.review_assert_typed_terms_binding(uuid,integer,uuid,integer,text,uuid,uuid,uuid,uuid,boolean,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_assert_typed_terms_binding(uuid,integer,uuid,integer,text,uuid,uuid,uuid,uuid,boolean,timestamptz) TO typed_review_validator;
-- The public-facing caller can only perform the applicable void assertion.
-- The inner helpers remain invoker functions. No general renderer, proof query,
-- or JSON result is exposed. The owner is not a member of any executor role.
GRANT CREATE ON SCHEMA bito_portal_private TO typed_review_validator;
ALTER FUNCTION bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean) SECURITY DEFINER;
ALTER FUNCTION bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean) OWNER TO typed_review_validator;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean) FROM PUBLIC;
ALTER FUNCTION bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid) SECURITY DEFINER;
ALTER FUNCTION bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid) OWNER TO typed_review_validator;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid) FROM PUBLIC;
ALTER FUNCTION bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb) SECURITY DEFINER;
ALTER FUNCTION bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb) OWNER TO typed_review_validator;
REVOKE ALL ON FUNCTION bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb) FROM PUBLIC;
REVOKE CREATE ON SCHEMA bito_portal_private FROM typed_review_validator;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean),bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb) TO typed_review_pub;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid) TO typed_review_bid;
DO $acl$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['bito_portal_private.fixture_role_refs','bito_portal_private.publications','bito_portal_private.publication_versions','bito_portal_private.exclusive_release_pins','bito_portal_private.brokerage_role_mandate_bindings','bito_portal_private.operator_profile_revisions','bito_portal_private.brokerage_role_drafts','bito_portal_private.agreement_document_releases','bito_portal_private.agreement_template_versions','bito_portal_private.agreement_template_reviews','bito_portal_private.terms_release_pins','bito_portal_private.object_terms_config_pins','bito_portal_private.object_terms_config_reviews','bito_portal_private.accounts','bito_portal_private.terms_versions','bito_portal_private.terms_version_withdrawals','bito_portal_private.object_fee_metadata','bito_portal_private.terms_evidence','bito_portal_private.terms_evidence_withdrawals'] LOOP
 IF NOT has_table_privilege('typed_review_validator',t,'SELECT')
 OR has_table_privilege('typed_review_validator',t,'INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN')
 OR has_table_privilege('typed_review_pub',t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN')
 OR has_table_privilege('typed_review_bid',t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN')
 OR has_table_privilege('typed_review_untrusted',t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN')
 THEN RAISE EXCEPTION 'Unexpected evaluator table ACL: %',t;END IF;
 END LOOP;
 IF has_schema_privilege('typed_review_validator','bito_portal_private','CREATE')
 OR pg_has_role('typed_review_pub','typed_review_validator','MEMBER') OR pg_has_role('typed_review_bid','typed_review_validator','MEMBER')
 OR has_function_privilege('typed_review_pub','bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid)','EXECUTE')
 OR has_function_privilege('typed_review_bid','bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean)','EXECUTE')
 OR has_function_privilege('typed_review_bid','bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb)','EXECUTE')
 OR has_function_privilege('typed_review_untrusted','bito_portal_private.review_typed_runtime_publication(uuid,integer,uuid,uuid,boolean)','EXECUTE')
 OR has_function_privilege('typed_review_untrusted','bito_portal_private.review_typed_runtime_bid(uuid,integer,uuid,uuid,uuid,uuid)','EXECUTE')
 OR has_function_privilege('typed_review_untrusted','bito_portal_private.review_typed_config_before_pin(uuid,uuid,jsonb)','EXECUTE')
 OR has_function_privilege('typed_review_pub','bito_portal_private.review_render_released_template(uuid,integer,jsonb)','EXECUTE')
 OR has_function_privilege('typed_review_bid','bito_portal_private.review_render_released_template(uuid,integer,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected evaluator execution ACL';END IF;
END $acl$;
-- Seller-side valid publication on the actual prior fixture; no buyer fee.
SET LOCAL ROLE typed_review_pub;
SELECT bito_portal_private.review_typed_runtime_publication('20000000-0000-4000-8000-000000000703',3,'20000000-0000-4000-8000-000000000704','20000000-0000-4000-8000-000000000753',true);
DO $denied$ BEGIN
 BEGIN PERFORM bito_portal_private.review_typed_runtime_publication('20000000-0000-4000-8000-000000000703',3,'20000000-0000-4000-8000-000000000704','20000000-0000-4000-8000-000000000751',true);
 RAISE EXCEPTION 'Wrong consent accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM * FROM bito_portal_private.agreement_template_versions;RAISE EXCEPTION 'Caller read source';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $denied$;
RESET ROLE;
-- Fresh release must have fresh receipts. First demonstrate denial with
-- the restricted bid executor; then insert the exact synthetic receipts
-- as fixture installer and verify successful execution via the void helper.
SET LOCAL ROLE typed_review_bid;
DO $denied$ BEGIN
 BEGIN PERFORM bito_portal_private.review_typed_runtime_bid('20000000-0000-4000-8000-000000000701',5,'20000000-0000-4000-8000-000000000702','20000000-0000-4000-8000-000000000709','20000000-0000-4000-8000-000000000710','20000000-0000-4000-8000-000000000711');
 RAISE EXCEPTION 'Stale receipt accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM * FROM bito_portal_private.terms_evidence;RAISE EXCEPTION 'Caller read source';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $denied$;
RESET ROLE;
INSERT INTO bito_portal_private.terms_evidence
SELECT gen_random_uuid(),v.id,v.terms_hash,'20000000-0000-4000-8000-000000000709','20000000-0000-4000-8000-000000000710','20000000-0000-4000-8000-000000000711',true,clock_timestamp(),NULL,p.publication_id,p.revision,CASE WHEN v.kind='buyer_fee' THEN 200 ELSE NULL END
FROM bito_portal_private.terms_release_pins p JOIN bito_portal_private.terms_versions v ON v.id IN(p.object_nda_version,p.buyer_fee_version)
WHERE p.publication_id='20000000-0000-4000-8000-000000000701' AND p.revision=5;
SET LOCAL ROLE typed_review_bid;
SELECT bito_portal_private.review_typed_runtime_bid('20000000-0000-4000-8000-000000000701',5,'20000000-0000-4000-8000-000000000702','20000000-0000-4000-8000-000000000709','20000000-0000-4000-8000-000000000710','20000000-0000-4000-8000-000000000711');
DO $scope$ BEGIN
 BEGIN PERFORM bito_portal_private.review_typed_runtime_bid('20000000-0000-4000-8000-000000000701',5,'20000000-0000-4000-8000-000000000702','20000000-0000-4000-8000-000000000709','20000000-0000-4000-8000-000000000710','20000000-0000-4000-8000-000000000799');
 RAISE EXCEPTION 'Wrong contact accepted';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'typed_account_scope' THEN RAISE;END IF;END;
END $scope$;
RESET ROLE;
\echo 'PASS: restricted typed evaluator, source RLS, no caller reads, isolated publication and bid assertions'
\ir test-review-typed-runtime-restricted-receipts.sql
