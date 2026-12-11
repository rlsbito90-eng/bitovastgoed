-- Extend the disposable legal-storage fixture only. Transactional.
DO $$ BEGIN IF current_database()<>'portal_ci' OR current_user<>'postgres' THEN RAISE EXCEPTION 'Wrong fixture'; END IF; END $$;
CREATE ROLE bito_review_transport_own NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE bito_review_transport_crm NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE TABLE public.user_roles(user_id uuid NOT NULL,role text NOT NULL);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.accounts ENABLE ROW LEVEL SECURITY;
CREATE TABLE bito_portal_private.terms_versions(id uuid PRIMARY KEY,kind text NOT NULL,object_id uuid,version_no integer NOT NULL,terms text NOT NULL,terms_hash text NOT NULL,valid_from timestamptz NOT NULL,valid_until timestamptz);
ALTER TABLE bito_portal_private.terms_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bito_portal_private.agreement_template_versions ADD COLUMN title text NOT NULL DEFAULT 'Fictief';
ALTER TABLE bito_portal_private.agreement_document_releases ADD COLUMN released_at timestamptz NOT NULL DEFAULT now();
-- Existing fixture live access routine is invoker; give it a limited owner
-- matching the separate production live-access executor, not a bypass role.
CREATE POLICY review_fixture_live_account ON bito_portal_private.accounts FOR SELECT TO bito_connect_exec_live_executor USING(true);
GRANT CREATE ON SCHEMA bito_portal_private TO bito_connect_exec_live_executor;
ALTER FUNCTION bito_portal_private.runtime_live_access(text,text,text) SECURITY DEFINER;
ALTER FUNCTION bito_portal_private.runtime_live_access(text,text,text) OWNER TO bito_connect_exec_live_executor;
REVOKE CREATE ON SCHEMA bito_portal_private FROM bito_connect_exec_live_executor;
