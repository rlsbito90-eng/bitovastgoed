-- DISPOSABLE only. Exercise the exact role/mandate proof helpers under a
-- dedicated non-superuser, non-BYPASSRLS, read-only owner. No production DDL.
DO $guard$ BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'postgres' OR session_user<>current_user
 OR to_regclass('bito_portal_private.brokerage_role_confirmations') IS NULL
 THEN RAISE EXCEPTION 'Disposable role proof fixture required';END IF;
END $guard$;
CREATE TEMP TABLE restricted_role_prior_rls ON COMMIT DROP AS
SELECT c.oid,c.relrowsecurity FROM pg_class c WHERE c.oid IN ('public.objecten'::regclass,'public.relaties'::regclass,'public.user_roles'::regclass,'bito_portal_private.brokerage_role_confirmations'::regclass,'bito_portal_private.brokerage_role_drafts'::regclass,'bito_portal_private.brokerage_role_conflict_reviews'::regclass,'bito_portal_private.brokerage_role_mandate_bindings'::regclass,'bito_portal_private.brokerage_role_evidence'::regclass,'bito_portal_private.brokerage_role_evidence_reviews'::regclass,'bito_portal_private.brokerage_role_evidence_withdrawals'::regclass,'bito_portal_private.brokerage_streams'::regclass,'bito_portal_private.brokerage_revisions'::regclass,'bito_portal_private.seller_permissions'::regclass,'bito_portal_private.exclusive_mandates'::regclass,'bito_portal_private.agreement_document_releases'::regclass,'bito_portal_private.agreement_template_versions'::regclass);
CREATE ROLE typed_role_proof_validator NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE typed_role_proof_caller NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
GRANT USAGE ON SCHEMA public,bito_portal_private TO typed_role_proof_validator;
GRANT USAGE ON SCHEMA bito_portal_private TO typed_role_proof_caller;
ALTER TABLE public.objecten ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON public.objecten FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT(id,is_archived,soft_deleted_at,verkoper_relatie_id,eigenaar_relatie_id) ON public.objecten TO typed_role_proof_validator;
ALTER TABLE public.relaties ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON public.relaties FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT(id,soft_deleted_at) ON public.relaties TO typed_role_proof_validator;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON public.user_roles FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT(user_id,role) ON public.user_roles TO typed_role_proof_validator;
ALTER TABLE bito_portal_private.brokerage_role_confirmations ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON bito_portal_private.brokerage_role_confirmations FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_confirmations TO typed_role_proof_validator;
ALTER TABLE bito_portal_private.brokerage_role_drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON bito_portal_private.brokerage_role_drafts FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_drafts TO typed_role_proof_validator;
ALTER TABLE bito_portal_private.brokerage_role_conflict_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON bito_portal_private.brokerage_role_conflict_reviews FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_conflict_reviews TO typed_role_proof_validator;
ALTER TABLE bito_portal_private.brokerage_role_mandate_bindings ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON bito_portal_private.brokerage_role_mandate_bindings FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_mandate_bindings TO typed_role_proof_validator;
ALTER TABLE bito_portal_private.brokerage_role_evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON bito_portal_private.brokerage_role_evidence FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_evidence TO typed_role_proof_validator;
ALTER TABLE bito_portal_private.brokerage_role_evidence_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON bito_portal_private.brokerage_role_evidence_reviews FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_evidence_reviews TO typed_role_proof_validator;
ALTER TABLE bito_portal_private.brokerage_role_evidence_withdrawals ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON bito_portal_private.brokerage_role_evidence_withdrawals FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_role_evidence_withdrawals TO typed_role_proof_validator;
ALTER TABLE bito_portal_private.brokerage_streams ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON bito_portal_private.brokerage_streams FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_streams TO typed_role_proof_validator;
ALTER TABLE bito_portal_private.brokerage_revisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON bito_portal_private.brokerage_revisions FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT ON bito_portal_private.brokerage_revisions TO typed_role_proof_validator;
ALTER TABLE bito_portal_private.seller_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON bito_portal_private.seller_permissions FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT ON bito_portal_private.seller_permissions TO typed_role_proof_validator;
ALTER TABLE bito_portal_private.exclusive_mandates ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON bito_portal_private.exclusive_mandates FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT ON bito_portal_private.exclusive_mandates TO typed_role_proof_validator;
ALTER TABLE bito_portal_private.agreement_document_releases ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON bito_portal_private.agreement_document_releases FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT ON bito_portal_private.agreement_document_releases TO typed_role_proof_validator;
ALTER TABLE bito_portal_private.agreement_template_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY typed_role_proof_read ON bito_portal_private.agreement_template_versions FOR SELECT TO typed_role_proof_validator USING(true);
GRANT SELECT ON bito_portal_private.agreement_template_versions TO typed_role_proof_validator;
GRANT EXECUTE ON FUNCTION bito_portal_private.review_role_assert_action(uuid,uuid,text),bito_portal_private.review_role_required_refs(uuid,timestamptz),bito_portal_private.review_role_obligation_inventory(uuid),bito_portal_private.review_role_current_proof(uuid,integer,uuid,text,uuid,timestamptz),bito_portal_private.review_role_bound_publication_permission(uuid,uuid,uuid,timestamptz) TO typed_role_proof_validator;
CREATE FUNCTION bito_portal_private.fixture_restricted_role_assert(o uuid,b uuid,a text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
BEGIN
 PERFORM bito_portal_private.review_role_assert_action(o,b,a);
END $fn$;
GRANT CREATE ON SCHEMA bito_portal_private TO typed_role_proof_validator;
ALTER FUNCTION bito_portal_private.fixture_restricted_role_assert(uuid,uuid,text) OWNER TO typed_role_proof_validator;
REVOKE CREATE ON SCHEMA bito_portal_private FROM typed_role_proof_validator;
REVOKE ALL ON FUNCTION bito_portal_private.fixture_restricted_role_assert(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION bito_portal_private.fixture_restricted_role_assert(uuid,uuid,text) TO typed_role_proof_caller;
DO $acl$ DECLARE t text; f text;BEGIN
 FOREACH t IN ARRAY ARRAY['public.objecten','public.relaties','public.user_roles','bito_portal_private.brokerage_role_confirmations','bito_portal_private.brokerage_role_drafts','bito_portal_private.brokerage_role_conflict_reviews','bito_portal_private.brokerage_role_mandate_bindings','bito_portal_private.brokerage_role_evidence','bito_portal_private.brokerage_role_evidence_reviews','bito_portal_private.brokerage_role_evidence_withdrawals','bito_portal_private.brokerage_streams','bito_portal_private.brokerage_revisions','bito_portal_private.seller_permissions','bito_portal_private.exclusive_mandates','bito_portal_private.agreement_document_releases','bito_portal_private.agreement_template_versions'] LOOP
 IF (CASE WHEN t LIKE 'public.%' THEN has_table_privilege('typed_role_proof_validator',t,'SELECT') OR NOT has_any_column_privilege('typed_role_proof_validator',t,'SELECT') ELSE NOT has_table_privilege('typed_role_proof_validator',t,'SELECT') END)
 OR has_table_privilege('typed_role_proof_validator',t,'INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN')
 OR has_any_column_privilege('typed_role_proof_validator',t,'INSERT,UPDATE,REFERENCES')
 OR has_table_privilege('typed_role_proof_caller',t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,MAINTAIN') THEN
 RAISE EXCEPTION 'Unexpected role proof access: %',t;END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid IN ('public.objecten'::regclass,'public.relaties'::regclass,'public.user_roles'::regclass) AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege('typed_role_proof_validator',a.attrelid,a.attnum,'SELECT') IS DISTINCT FROM
 (CASE a.attrelid WHEN 'public.objecten'::regclass THEN a.attname IN ('id','is_archived','soft_deleted_at','verkoper_relatie_id','eigenaar_relatie_id') WHEN 'public.relaties'::regclass THEN a.attname IN ('id','soft_deleted_at') ELSE a.attname IN ('user_id','role') END))
 THEN RAISE EXCEPTION 'Unexpected CRM column access';END IF;
 FOREACH f IN ARRAY ARRAY['bito_portal_private.review_role_assert_action(uuid,uuid,text)','bito_portal_private.review_role_required_refs(uuid,timestamptz)','bito_portal_private.review_role_obligation_inventory(uuid)','bito_portal_private.review_role_current_proof(uuid,integer,uuid,text,uuid,timestamptz)','bito_portal_private.review_role_bound_publication_permission(uuid,uuid,uuid,timestamptz)'] LOOP
 IF has_function_privilege('typed_role_proof_caller',f,'EXECUTE') OR NOT has_function_privilege('typed_role_proof_validator',f,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected proof function ACL: %',f;END IF;
 END LOOP;
 IF has_schema_privilege('typed_role_proof_validator','bito_portal_private','CREATE') OR pg_has_role('typed_role_proof_caller','typed_role_proof_validator','MEMBER')
 OR has_function_privilege('anon','bito_portal_private.fixture_restricted_role_assert(uuid,uuid,text)','EXECUTE') OR has_function_privilege('authenticated','bito_portal_private.fixture_restricted_role_assert(uuid,uuid,text)','EXECUTE')
 OR has_function_privilege('service_role','bito_portal_private.fixture_restricted_role_assert(uuid,uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected proof boundary ACL';END IF;
END $acl$;
-- Stable read-role helper uses the same verified role sources, without acquiring the action lock.
ALTER FUNCTION bito_portal_private.review_role_required_refs(uuid,timestamptz) STABLE;
ALTER FUNCTION bito_portal_private.review_role_current_proof(uuid,integer,uuid,text,uuid,timestamptz) STABLE;
ALTER FUNCTION bito_portal_private.review_role_bound_publication_permission(uuid,uuid,uuid,timestamptz) STABLE;
ALTER FUNCTION bito_portal_private.review_role_obligation_inventory(uuid) STABLE;
\i scripts/portal/review-typed-read-role.sql
GRANT EXECUTE ON FUNCTION bito_portal_private.review_typed_read_role(uuid,timestamptz) TO typed_role_proof_validator;
SET LOCAL ROLE typed_role_proof_validator;
DO $read$ BEGIN
 IF bito_portal_private.review_typed_read_role('20000000-0000-4000-8000-000000000006',clock_timestamp())->>'side' IS DISTINCT FROM 'verkoper' OR bito_portal_private.review_typed_read_role('20000000-0000-4000-8000-000000000007',clock_timestamp())->>'side' IS DISTINCT FROM 'koper' THEN RAISE EXCEPTION 'Current read role mismatch';END IF;
END $read$;
RESET ROLE;
DROP FUNCTION bito_portal_private.review_typed_read_role(uuid,timestamptz);
ALTER FUNCTION bito_portal_private.review_role_required_refs(uuid,timestamptz) VOLATILE;
ALTER FUNCTION bito_portal_private.review_role_current_proof(uuid,integer,uuid,text,uuid,timestamptz) VOLATILE;
ALTER FUNCTION bito_portal_private.review_role_bound_publication_permission(uuid,uuid,uuid,timestamptz) VOLATILE;
ALTER FUNCTION bito_portal_private.review_role_obligation_inventory(uuid) VOLATILE;
-- Earlier fixture reconciled both brokerage roles, reviewed mandates, and
-- created verified buyer proof. Test the actual evaluators, not stand-ins.
SET LOCAL ROLE typed_role_proof_caller;
SELECT bito_portal_private.fixture_restricted_role_assert('20000000-0000-4000-8000-000000000006',NULL,'publication');
SELECT bito_portal_private.fixture_restricted_role_assert('20000000-0000-4000-8000-000000000007','20000000-0000-4000-8000-000000000004','bid');
DO $denied$ BEGIN
 BEGIN PERFORM bito_portal_private.fixture_restricted_role_assert('20000000-0000-4000-8000-000000000007','20000000-0000-4000-8000-000000000005','bid');
 RAISE EXCEPTION 'Seller passed as buyer';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'buyer_not_current' THEN RAISE;END IF;END;
 BEGIN PERFORM * FROM bito_portal_private.brokerage_role_evidence;RAISE EXCEPTION 'Caller read proof';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $denied$;
RESET ROLE;
SAVEPOINT proof_withdrawal;
INSERT INTO bito_portal_private.brokerage_role_evidence_withdrawals(evidence_id,reason,withdrawn_by)
VALUES('20000000-0000-4000-8000-000000000822','Fictieve intrekking in beperkte rechtenproef','20000000-0000-4000-8000-000000000001');
SET LOCAL ROLE typed_role_proof_caller;
DO $withdrawn$ BEGIN
 BEGIN PERFORM bito_portal_private.fixture_restricted_role_assert('20000000-0000-4000-8000-000000000007','20000000-0000-4000-8000-000000000004','bid');
 RAISE EXCEPTION 'Withdrawn proof passed';EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM<>'buyer_engagement_and_fee_required' THEN RAISE;END IF;END;
END $withdrawn$;
RESET ROLE;
ROLLBACK TO SAVEPOINT proof_withdrawal;
RELEASE SAVEPOINT proof_withdrawal;
-- Remove temporary proof boundary before concurrency fixture can be retained.
DROP FUNCTION bito_portal_private.fixture_restricted_role_assert(uuid,uuid,text);
REVOKE EXECUTE ON FUNCTION bito_portal_private.review_role_assert_action(uuid,uuid,text),bito_portal_private.review_role_required_refs(uuid,timestamptz),bito_portal_private.review_role_obligation_inventory(uuid),bito_portal_private.review_role_current_proof(uuid,integer,uuid,text,uuid,timestamptz),bito_portal_private.review_role_bound_publication_permission(uuid,uuid,uuid,timestamptz) FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON public.objecten;
REVOKE SELECT(id,is_archived,soft_deleted_at,verkoper_relatie_id,eigenaar_relatie_id) ON public.objecten FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON public.relaties;
REVOKE SELECT(id,soft_deleted_at) ON public.relaties FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON public.user_roles;
REVOKE SELECT(user_id,role) ON public.user_roles FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON bito_portal_private.brokerage_role_confirmations;
REVOKE SELECT ON bito_portal_private.brokerage_role_confirmations FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON bito_portal_private.brokerage_role_drafts;
REVOKE SELECT ON bito_portal_private.brokerage_role_drafts FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON bito_portal_private.brokerage_role_conflict_reviews;
REVOKE SELECT ON bito_portal_private.brokerage_role_conflict_reviews FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON bito_portal_private.brokerage_role_mandate_bindings;
REVOKE SELECT ON bito_portal_private.brokerage_role_mandate_bindings FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON bito_portal_private.brokerage_role_evidence;
REVOKE SELECT ON bito_portal_private.brokerage_role_evidence FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON bito_portal_private.brokerage_role_evidence_reviews;
REVOKE SELECT ON bito_portal_private.brokerage_role_evidence_reviews FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON bito_portal_private.brokerage_role_evidence_withdrawals;
REVOKE SELECT ON bito_portal_private.brokerage_role_evidence_withdrawals FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON bito_portal_private.brokerage_streams;
REVOKE SELECT ON bito_portal_private.brokerage_streams FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON bito_portal_private.brokerage_revisions;
REVOKE SELECT ON bito_portal_private.brokerage_revisions FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON bito_portal_private.seller_permissions;
REVOKE SELECT ON bito_portal_private.seller_permissions FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON bito_portal_private.exclusive_mandates;
REVOKE SELECT ON bito_portal_private.exclusive_mandates FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON bito_portal_private.agreement_document_releases;
REVOKE SELECT ON bito_portal_private.agreement_document_releases FROM typed_role_proof_validator;
DROP POLICY typed_role_proof_read ON bito_portal_private.agreement_template_versions;
REVOKE SELECT ON bito_portal_private.agreement_template_versions FROM typed_role_proof_validator;
REVOKE USAGE ON SCHEMA public,bito_portal_private FROM typed_role_proof_validator;
REVOKE USAGE ON SCHEMA bito_portal_private FROM typed_role_proof_caller;
DO $restore$ DECLARE x record;BEGIN
 FOR x IN SELECT oid::regclass AS target FROM restricted_role_prior_rls WHERE NOT relrowsecurity LOOP
 EXECUTE format('ALTER TABLE %s DISABLE ROW LEVEL SECURITY',x.target);END LOOP;
END $restore$;
DROP TABLE restricted_role_prior_rls;
DROP ROLE typed_role_proof_caller,typed_role_proof_validator;
SELECT 'RESTRICTED_REAL_ROLE_PROOF_DISPOSABLE_PASS' AS result;
