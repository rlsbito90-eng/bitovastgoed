-- Closed installation only: run first with ROLLBACK, after exact source review.
-- The old seven LOGIN roles and their passwords are never modified.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $guard$
BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres'
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND NOT rolsuper AND rolcreaterole AND rolbypassrls)
 OR to_regnamespace('bito_portal_private') IS NULL OR to_regnamespace('bito_connect_auth') IS NOT NULL
 OR (SELECT count(*) FROM pg_class WHERE relnamespace=to_regnamespace('bito_portal_private') AND relkind='r')<>47
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_')<>23
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,length('bito_connect_exec_'))='bito_connect_exec_')<>24
 OR (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_portal_account_admin','bito_portal_legal_admin','bito_portal_mandate_admin','bito_portal_internal_publication','bito_portal_internal_history','bito_portal_internal_followup','bito_portal_internal_budget') AND rolcanlogin AND rolvaliduntil='infinity'::timestamptz)<>7
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname LIKE 'bito_portal_v2_%')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE (left(rolname::text,12)='bito_portal_' OR left(rolname::text,length('bito_connect_exec_'))='bito_connect_exec_') AND (rolinherit OR rolbypassrls OR rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR (rolcanlogin AND rolname NOT IN ('bito_portal_account_admin','bito_portal_legal_admin','bito_portal_mandate_admin','bito_portal_internal_publication','bito_portal_internal_history','bito_portal_internal_followup','bito_portal_internal_budget'))))
 OR EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname IN ('bito_portal_account_admin','bito_portal_legal_admin','bito_portal_mandate_admin','bito_portal_internal_publication','bito_portal_internal_history','bito_portal_internal_followup','bito_portal_internal_budget'))
 OR (SELECT count(*) FROM bito_portal_private.settings)<>1
 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('bito_portal_private.internal_request_budgets') AND relrowsecurity AND relforcerowsecurity)
 THEN RAISE EXCEPTION 'Wrong live release baseline'; END IF;
END $guard$;
CREATE TEMP TABLE connect_v2_allowlist(old_role text NOT NULL,new_role text NOT NULL,signature text NOT NULL,PRIMARY KEY(new_role,signature)) ON COMMIT DROP;
INSERT INTO connect_v2_allowlist VALUES
('bito_portal_account_admin','bito_portal_v2_account','bito_portal_private.runtime_approve_verified_source(uuid,jsonb,text)'),
('bito_portal_account_admin','bito_portal_v2_account','bito_portal_private.runtime_contact_control(uuid,uuid,uuid,integer,boolean,text)'),
('bito_portal_account_admin','bito_portal_v2_account','bito_portal_private.runtime_contact_control_read(uuid,uuid,uuid)'),
('bito_portal_account_admin','bito_portal_v2_account','bito_portal_private.runtime_inbox_contacts(uuid,uuid,integer,text)'),
('bito_portal_account_admin','bito_portal_v2_account','bito_portal_private.runtime_inbox_rows(uuid,uuid)'),
('bito_portal_account_admin','bito_portal_v2_account','bito_portal_private.runtime_inbox_transition(uuid,uuid,integer,text)'),
('bito_portal_account_admin','bito_portal_v2_account','bito_portal_private.runtime_internal_session_exists(uuid,uuid)'),
('bito_portal_account_admin','bito_portal_v2_account','bito_portal_private.runtime_onboarding_review_identity(uuid,uuid,integer)'),
('bito_portal_account_admin','bito_portal_v2_account','bito_portal_private.runtime_onboarding_review_read(uuid,uuid)'),
('bito_portal_account_admin','bito_portal_v2_account','bito_portal_private.runtime_reactivate_verified_source(uuid,jsonb,text)'),
('bito_portal_account_admin','bito_portal_v2_account','bito_portal_private.runtime_reactivation_identity(uuid,uuid,integer)'),
('bito_portal_account_admin','bito_portal_v2_account','bito_portal_private.runtime_reactivation_read(uuid,uuid)'),
('bito_portal_account_admin','bito_portal_v2_account','bito_portal_private.runtime_request_onboarding_correction(uuid,jsonb)'),
('bito_portal_legal_admin','bito_portal_v2_legal','bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid)'),
('bito_portal_legal_admin','bito_portal_v2_legal','bito_portal_private.runtime_object_config(uuid,jsonb)'),
('bito_portal_legal_admin','bito_portal_v2_legal','bito_portal_private.runtime_platform_activation_status(uuid)'),
('bito_portal_legal_admin','bito_portal_v2_legal','bito_portal_private.runtime_template_admin(uuid,jsonb)'),
('bito_portal_legal_admin','bito_portal_v2_legal','bito_portal_private.runtime_template_history(uuid,text)'),
('bito_portal_mandate_admin','bito_portal_v2_mandate','bito_portal_private.runtime_mandate_invites(uuid,jsonb,text)'),
('bito_portal_internal_publication','bito_portal_v2_publication','bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb)'),
('bito_portal_internal_history','bito_portal_v2_history','bito_portal_private.runtime_agreement_history(uuid,jsonb)'),
('bito_portal_internal_history','bito_portal_v2_history','bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid)'),
('bito_portal_internal_followup','bito_portal_v2_followup','bito_portal_private.runtime_interest_followups(uuid,jsonb)'),
('bito_portal_internal_budget','bito_portal_v2_budget','bito_portal_private.consume_internal_request_budget(text)');
DO $verify_old$
BEGIN
 IF (SELECT count(*) FROM connect_v2_allowlist)<>24 OR EXISTS(SELECT 1 FROM connect_v2_allowlist a WHERE to_regprocedure(a.signature) IS NULL OR NOT has_function_privilege(a.old_role,to_regprocedure(a.signature),'EXECUTE') OR NOT has_function_privilege(current_user,to_regprocedure(a.signature),'EXECUTE WITH GRANT OPTION'))
 THEN RAISE EXCEPTION 'Approved source function grant missing'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles r JOIN pg_proc p ON p.pronamespace=to_regnamespace('bito_portal_private') WHERE r.rolname IN ('bito_portal_account_admin','bito_portal_legal_admin','bito_portal_mandate_admin','bito_portal_internal_publication','bito_portal_internal_history','bito_portal_internal_followup','bito_portal_internal_budget') AND has_function_privilege(r.oid,p.oid,'EXECUTE') AND NOT EXISTS(SELECT 1 FROM connect_v2_allowlist a WHERE a.old_role=r.rolname AND to_regprocedure(a.signature)=p.oid) AND NOT (r.rolname='bito_portal_legal_admin' AND p.oid=to_regprocedure('bito_portal_private.runtime_activate_platform_document(uuid,uuid,uuid,text)')))
 THEN RAISE EXCEPTION 'Unexpected existing private privilege'; END IF;
END $verify_old$;
CREATE ROLE bito_portal_v2_account NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2 PASSWORD NULL VALID UNTIL '2000-01-01 00:00:00+00';
GRANT USAGE ON SCHEMA bito_portal_private TO bito_portal_v2_account;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_approve_verified_source(uuid,jsonb,text) TO bito_portal_v2_account;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_contact_control(uuid,uuid,uuid,integer,boolean,text) TO bito_portal_v2_account;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_contact_control_read(uuid,uuid,uuid) TO bito_portal_v2_account;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_inbox_contacts(uuid,uuid,integer,text) TO bito_portal_v2_account;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_inbox_rows(uuid,uuid) TO bito_portal_v2_account;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_inbox_transition(uuid,uuid,integer,text) TO bito_portal_v2_account;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_internal_session_exists(uuid,uuid) TO bito_portal_v2_account;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_onboarding_review_identity(uuid,uuid,integer) TO bito_portal_v2_account;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_onboarding_review_read(uuid,uuid) TO bito_portal_v2_account;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_reactivate_verified_source(uuid,jsonb,text) TO bito_portal_v2_account;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_reactivation_identity(uuid,uuid,integer) TO bito_portal_v2_account;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_reactivation_read(uuid,uuid) TO bito_portal_v2_account;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_request_onboarding_correction(uuid,jsonb) TO bito_portal_v2_account;
CREATE ROLE bito_portal_v2_legal NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2 PASSWORD NULL VALID UNTIL '2000-01-01 00:00:00+00';
GRANT USAGE ON SCHEMA bito_portal_private TO bito_portal_v2_legal;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid) TO bito_portal_v2_legal;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_object_config(uuid,jsonb) TO bito_portal_v2_legal;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_platform_activation_status(uuid) TO bito_portal_v2_legal;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_template_admin(uuid,jsonb) TO bito_portal_v2_legal;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_template_history(uuid,text) TO bito_portal_v2_legal;
CREATE ROLE bito_portal_v2_mandate NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2 PASSWORD NULL VALID UNTIL '2000-01-01 00:00:00+00';
GRANT USAGE ON SCHEMA bito_portal_private TO bito_portal_v2_mandate;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_mandate_invites(uuid,jsonb,text) TO bito_portal_v2_mandate;
CREATE ROLE bito_portal_v2_publication NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2 PASSWORD NULL VALID UNTIL '2000-01-01 00:00:00+00';
GRANT USAGE ON SCHEMA bito_portal_private TO bito_portal_v2_publication;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb) TO bito_portal_v2_publication;
CREATE ROLE bito_portal_v2_history NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2 PASSWORD NULL VALID UNTIL '2000-01-01 00:00:00+00';
GRANT USAGE ON SCHEMA bito_portal_private TO bito_portal_v2_history;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_agreement_history(uuid,jsonb) TO bito_portal_v2_history;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid) TO bito_portal_v2_history;
CREATE ROLE bito_portal_v2_followup NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2 PASSWORD NULL VALID UNTIL '2000-01-01 00:00:00+00';
GRANT USAGE ON SCHEMA bito_portal_private TO bito_portal_v2_followup;
GRANT EXECUTE ON FUNCTION bito_portal_private.runtime_interest_followups(uuid,jsonb) TO bito_portal_v2_followup;
CREATE ROLE bito_portal_v2_budget NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL '2000-01-01 00:00:00+00';
GRANT USAGE ON SCHEMA bito_portal_private TO bito_portal_v2_budget;
GRANT EXECUTE ON FUNCTION bito_portal_private.consume_internal_request_budget(text) TO bito_portal_v2_budget;
DO $verify_new$
BEGIN
 IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('bito_portal_v2_account','bito_portal_v2_legal','bito_portal_v2_mandate','bito_portal_v2_publication','bito_portal_v2_history','bito_portal_v2_followup','bito_portal_v2_budget') AND NOT rolcanlogin AND NOT rolinherit AND NOT rolbypassrls AND NOT rolsuper AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND rolvaliduntil='2000-01-01 00:00:00+00'::timestamptz)<>7
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_')<>30
 OR (SELECT count(*) FROM pg_roles WHERE left(rolname::text,12)='bito_portal_' AND rolcanlogin)<>7
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('bito_portal_account_admin','bito_portal_legal_admin','bito_portal_mandate_admin','bito_portal_internal_publication','bito_portal_internal_history','bito_portal_internal_followup','bito_portal_internal_budget') AND NOT rolcanlogin)
 OR EXISTS(SELECT 1 FROM pg_roles r JOIN pg_auth_members m ON m.member=r.oid WHERE r.rolname IN ('bito_portal_v2_account','bito_portal_v2_legal','bito_portal_v2_mandate','bito_portal_v2_publication','bito_portal_v2_history','bito_portal_v2_followup','bito_portal_v2_budget'))
 OR EXISTS(SELECT 1 FROM pg_roles r JOIN pg_policy p ON r.oid=ANY(p.polroles) WHERE r.rolname IN ('bito_portal_v2_account','bito_portal_v2_legal','bito_portal_v2_mandate','bito_portal_v2_publication','bito_portal_v2_history','bito_portal_v2_followup','bito_portal_v2_budget'))
 OR EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname IN ('bito_portal_v2_account','bito_portal_v2_legal','bito_portal_v2_mandate','bito_portal_v2_publication','bito_portal_v2_history','bito_portal_v2_followup','bito_portal_v2_budget') AND (has_schema_privilege(r.oid,'bito_portal_private','CREATE') OR NOT has_schema_privilege(r.oid,'bito_portal_private','USAGE')))
 OR EXISTS(SELECT 1 FROM pg_roles r JOIN pg_class c ON c.relnamespace=to_regnamespace('bito_portal_private') AND c.relkind IN ('r','p','v','m','f') WHERE r.rolname IN ('bito_portal_v2_account','bito_portal_v2_legal','bito_portal_v2_mandate','bito_portal_v2_publication','bito_portal_v2_history','bito_portal_v2_followup','bito_portal_v2_budget') AND has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
 OR EXISTS(SELECT 1 FROM pg_roles r JOIN pg_proc p ON p.pronamespace=to_regnamespace('bito_portal_private') WHERE r.rolname IN ('bito_portal_v2_account','bito_portal_v2_legal','bito_portal_v2_mandate','bito_portal_v2_publication','bito_portal_v2_history','bito_portal_v2_followup','bito_portal_v2_budget') AND has_function_privilege(r.oid,p.oid,'EXECUTE') IS DISTINCT FROM EXISTS(SELECT 1 FROM connect_v2_allowlist a WHERE a.new_role=r.rolname AND to_regprocedure(a.signature)=p.oid))
 OR EXISTS(SELECT 1 FROM connect_v2_allowlist a WHERE has_function_privilege(a.new_role,to_regprocedure(a.signature),'EXECUTE WITH GRANT OPTION'))
 OR EXISTS(SELECT 1 FROM bito_portal_private.settings WHERE enabled IS DISTINCT FROM false OR external_issuer IS NOT NULL)
 THEN RAISE EXCEPTION 'Durable role isolation check failed'; END IF;
END $verify_new$;
SELECT 'BITO_DURABLE_V2_CLOSED_INSTALL_PASS' AS result;
ROLLBACK;
