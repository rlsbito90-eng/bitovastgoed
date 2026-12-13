-- DISPOSABLE review only. Candidate trigger manifest, not an installer.
-- Uses the previously validated fail-fast shared advisory lock. No managed
-- auth triggers, grants, ownership changes, or edits to existing trigger bodies.
DO $guard$ BEGIN
 IF current_database()<>'typed_render_review' OR current_user<>session_user
 OR to_regclass('bito_portal_private.fixture_source') IS NULL
 THEN RAISE EXCEPTION 'Disposable source coverage fixture required';END IF;
END $guard$;
DO $private$ DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['accounts','agreement_document_releases','agreement_template_drafts','agreement_template_reviews','agreement_template_versions','brokerage_revisions','brokerage_role_confirmations','brokerage_role_conflict_reviews','brokerage_role_drafts','brokerage_role_evidence','brokerage_role_evidence_reviews','brokerage_role_evidence_withdrawals','brokerage_role_mandate_bindings','brokerage_streams','contact_access_events','exclusive_mandates','exclusive_release_pins','mandate_invites','mandate_renewal_proposals','media_drafts','media_releases','object_fee_metadata','object_terms_config_pins','object_terms_config_reviews','object_terms_configs','onboarding_corrections','onboarding_evidence_replacements','onboarding_nda_bindings','onboarding_nda_evidence','onboarding_reactivations','operator_profile_revisions','pilot_legal_evidence','platform_document_activations','prepared_media','prepared_media_source_bindings','publication_account_grants','publication_drafts','publication_relation_grants','publication_versions','publications','released_brochures','seller_permissions','settings','terms_evidence','terms_evidence_withdrawals','terms_release_pins','terms_version_withdrawals','terms_versions'] LOOP
 IF to_regclass('bito_portal_private.'||t) IS NULL THEN RAISE EXCEPTION 'Missing source: %',t;END IF;
 EXECUTE format('CREATE TRIGGER typed_legal_source_statement BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON bito_portal_private.%I FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_typed_source_writer()',t);
 EXECUTE format('ALTER TABLE bito_portal_private.%I ENABLE ALWAYS TRIGGER typed_legal_source_statement',t);
 END LOOP;
END $private$;
-- Check actual final row values (not UPDATE OF column names). A BEFORE
-- trigger elsewhere can rewrite values even when the column was not named.
-- AFTER UPDATE does not permit a conflicting transaction to commit: raising
-- an exception aborts the statement. Insertion/deletion/truncate is guarded
-- before the statement. Ordinary non-legal field edits are not gated.
CREATE TRIGGER typed_legal_crm_statement BEFORE INSERT OR DELETE OR TRUNCATE ON public.objecten FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
CREATE TRIGGER typed_legal_crm_update AFTER UPDATE ON public.objecten FOR EACH ROW WHEN (OLD.id IS DISTINCT FROM NEW.id OR OLD.status IS DISTINCT FROM NEW.status OR OLD.is_archived IS DISTINCT FROM NEW.is_archived OR OLD.soft_deleted_at IS DISTINCT FROM NEW.soft_deleted_at OR OLD.verkoper_relatie_id IS DISTINCT FROM NEW.verkoper_relatie_id OR OLD.eigenaar_relatie_id IS DISTINCT FROM NEW.eigenaar_relatie_id OR OLD.aanbieder_relatie_id IS DISTINCT FROM NEW.aanbieder_relatie_id) EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
ALTER TABLE public.objecten ENABLE ALWAYS TRIGGER typed_legal_crm_statement;
ALTER TABLE public.objecten ENABLE ALWAYS TRIGGER typed_legal_crm_update;
CREATE TRIGGER typed_legal_crm_statement BEFORE INSERT OR DELETE OR TRUNCATE ON public.relaties FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
CREATE TRIGGER typed_legal_crm_update AFTER UPDATE ON public.relaties FOR EACH ROW WHEN (OLD.id IS DISTINCT FROM NEW.id OR OLD.soft_deleted_at IS DISTINCT FROM NEW.soft_deleted_at OR OLD.bedrijfsnaam IS DISTINCT FROM NEW.bedrijfsnaam OR OLD.kvk_nummer IS DISTINCT FROM NEW.kvk_nummer OR OLD.vestigingsadres IS DISTINCT FROM NEW.vestigingsadres OR OLD.vestigingspostcode IS DISTINCT FROM NEW.vestigingspostcode OR OLD.vestigingsplaats IS DISTINCT FROM NEW.vestigingsplaats OR OLD.vestigingsland IS DISTINCT FROM NEW.vestigingsland) EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
ALTER TABLE public.relaties ENABLE ALWAYS TRIGGER typed_legal_crm_statement;
ALTER TABLE public.relaties ENABLE ALWAYS TRIGGER typed_legal_crm_update;
CREATE TRIGGER typed_legal_crm_statement BEFORE INSERT OR DELETE OR TRUNCATE ON public.relatie_contactpersonen FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
CREATE TRIGGER typed_legal_crm_update AFTER UPDATE ON public.relatie_contactpersonen FOR EACH ROW WHEN (OLD.id IS DISTINCT FROM NEW.id OR OLD.relatie_id IS DISTINCT FROM NEW.relatie_id OR OLD.email IS DISTINCT FROM NEW.email OR OLD.naam IS DISTINCT FROM NEW.naam) EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
ALTER TABLE public.relatie_contactpersonen ENABLE ALWAYS TRIGGER typed_legal_crm_statement;
ALTER TABLE public.relatie_contactpersonen ENABLE ALWAYS TRIGGER typed_legal_crm_update;
CREATE TRIGGER typed_legal_crm_statement BEFORE INSERT OR DELETE OR TRUNCATE ON public.user_roles FOR EACH STATEMENT EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
CREATE TRIGGER typed_legal_crm_update AFTER UPDATE ON public.user_roles FOR EACH ROW WHEN (OLD.user_id IS DISTINCT FROM NEW.user_id OR OLD.role IS DISTINCT FROM NEW.role) EXECUTE FUNCTION bito_portal_private.review_typed_source_writer();
ALTER TABLE public.user_roles ENABLE ALWAYS TRIGGER typed_legal_crm_statement;
ALTER TABLE public.user_roles ENABLE ALWAYS TRIGGER typed_legal_crm_update;
DO $verify$ BEGIN
 IF (SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='bito_portal_private'::regnamespace AND t.tgname='typed_legal_source_statement' AND t.tgenabled='A')<>48
 OR (SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='public'::regnamespace AND t.tgname IN ('typed_legal_crm_statement','typed_legal_crm_update') AND t.tgenabled='A')<>8
 THEN RAISE EXCEPTION 'Incomplete candidate coverage';END IF;
END $verify$;
