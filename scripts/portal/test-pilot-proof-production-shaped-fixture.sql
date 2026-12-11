-- Extend the disposable legal-storage fixture only. Transactional.
DO $$ BEGIN IF current_database()<>'portal_ci' OR current_user<>'postgres' THEN RAISE EXCEPTION 'Wrong fixture'; END IF; END $$;
CREATE ROLE bito_portal_receipt_reader NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE bito_portal_v2_history NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE TABLE public.user_roles(user_id uuid NOT NULL,role text NOT NULL);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.accounts ENABLE ROW LEVEL SECURITY;
CREATE TABLE bito_portal_private.terms_versions(id uuid PRIMARY KEY,kind text NOT NULL,object_id uuid,version_no integer NOT NULL,terms text NOT NULL,terms_hash text NOT NULL,valid_from timestamptz NOT NULL,valid_until timestamptz);
ALTER TABLE bito_portal_private.terms_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.agreement_template_versions ADD COLUMN title text NOT NULL DEFAULT 'Fictief';
ALTER TABLE bito_portal_private.agreement_document_releases ADD COLUMN released_at timestamptz NOT NULL DEFAULT now();
-- Reconstruct the relevant existing production grants in disposable CI.
-- Preserve the actual invoker mode of runtime_live_access and existing core's
-- legal validity check. No fixture change to that function.
CREATE ROLE bito_connect_exec_internal_history_executor NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA bito_portal_private TO bito_connect_exec_internal_history_executor,bito_portal_receipt_reader,bito_portal_v2_history;
GRANT USAGE ON SCHEMA public TO bito_connect_exec_internal_history_executor,bito_connect_exec_receipt_executor;
GRANT SELECT ON bito_portal_private.accounts,bito_portal_private.settings,bito_portal_private.onboarding_nda_bindings,public.relaties,public.relatie_contactpersonen TO bito_connect_exec_receipt_executor;
CREATE POLICY review_existing_receipt_accounts ON bito_portal_private.accounts FOR SELECT TO bito_connect_exec_receipt_executor USING(true);
CREATE POLICY review_existing_receipt_bindings ON bito_portal_private.onboarding_nda_bindings FOR SELECT TO bito_connect_exec_receipt_executor USING(true);
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_live_access(text,text,text) TO bito_connect_exec_receipt_executor;
GRANT SELECT ON bito_portal_private.onboarding_nda_bindings,public.user_roles,public.relaties TO bito_connect_exec_internal_history_executor;
CREATE POLICY review_existing_history_bindings ON bito_portal_private.onboarding_nda_bindings FOR SELECT TO bito_connect_exec_internal_history_executor USING(true);
CREATE POLICY review_existing_history_admin ON public.user_roles FOR SELECT TO bito_connect_exec_internal_history_executor USING(role='admin');
GRANT SELECT ON bito_portal_private.terms_versions TO bito_connect_exec_receipt_executor,bito_connect_exec_internal_history_executor;
CREATE POLICY review_existing_terms_read ON bito_portal_private.terms_versions FOR SELECT TO bito_connect_exec_receipt_executor,bito_connect_exec_internal_history_executor USING(true);
ALTER TABLE bito_portal_private.terms_versions FORCE ROW LEVEL SECURITY;
-- The account approval trigger executes as account executor in the real
-- path; fixture rows are inserted by the disposable installer only.
