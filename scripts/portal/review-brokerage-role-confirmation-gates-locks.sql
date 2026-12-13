-- DISPOSABLE REVIEW ONLY. Conservative first-pilot lock strategy.
-- Table locks deliberately serialize legal writes across objects. Not a
-- production installer: actual permissions, all legacy access dependencies
-- and acceptable CRM contention still require validation.
DO $guard$ BEGIN
 IF current_database()<>'portal_ci' OR current_user<>'bito_fixture_installer' OR session_user<>current_user
 OR to_regclass('bito_portal_private.brokerage_role_confirmations') IS NULL
 THEN RAISE EXCEPTION 'Disposable concurrency fixture required'; END IF;
END $guard$;
CREATE FUNCTION bito_portal_private.review_role_lock_sources()
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'fresh_read_committed_required' USING ERRCODE='42501';
 END IF;
 -- SHARE ROW EXCLUSIVE conflicts with ordinary INSERT/UPDATE/DELETE even
 -- from writers that do not participate in our advisory lock convention.
 -- NOWAIT: refuse rather than hold up another active CRM writer.
 LOCK TABLE public.objecten, public.relaties, public.user_roles,
 bito_portal_private.accounts, bito_portal_private.agreement_document_releases,
 bito_portal_private.agreement_template_versions, bito_portal_private.brokerage_role_drafts,
 bito_portal_private.brokerage_role_evidence, bito_portal_private.brokerage_role_evidence_reviews,
 bito_portal_private.brokerage_role_evidence_withdrawals, bito_portal_private.brokerage_role_conflict_reviews,
 bito_portal_private.brokerage_role_mandate_bindings, bito_portal_private.brokerage_role_confirmations,
 bito_portal_private.brokerage_streams, bito_portal_private.brokerage_revisions,
 bito_portal_private.seller_permissions, bito_portal_private.exclusive_mandates,
 bito_portal_private.publications, bito_portal_private.publication_versions,
 bito_portal_private.publication_drafts, bito_portal_private.exclusive_release_pins,
 bito_portal_private.object_terms_config_reviews, bito_portal_private.object_terms_config_pins,
 bito_portal_private.terms_release_pins, bito_portal_private.terms_versions,
 bito_portal_private.object_fee_metadata, bito_portal_private.terms_version_withdrawals,
 bito_portal_private.terms_evidence, bito_portal_private.terms_evidence_withdrawals
 IN SHARE ROW EXCLUSIVE MODE NOWAIT;
END $fn$;
REVOKE ALL ON FUNCTION bito_portal_private.review_role_lock_sources() FROM PUBLIC,anon,authenticated,service_role,bito_portal_brokerage_read,bito_portal_brokerage_write,bito_role_session_read,bito_role_session_write,bito_role_session_read_exec,bito_role_session_write_exec;
