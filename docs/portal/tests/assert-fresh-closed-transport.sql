-- Disposable rehearsal ONLY. No production authorization or credentials.
-- Run after all fresh executor ACLs have been installed in the existing rollback.
do $guard$
begin
 if current_database()<>'portal_ci' or current_user<>'postgres'
 or not exists(select 1 from pg_roles where rolname='portal_ci_fresh_account_executor' and not rolcanlogin)
 or exists(select 1 from pg_roles where left(rolname::text,12)='bito_portal_')
 then raise exception 'Not a clean disposable transport rehearsal';end if;
end $guard$;
create role portal_ci_fresh_session_executor nologin noinherit nobypassrls;
grant usage on schema auth,bito_portal_private to portal_ci_fresh_session_executor;
grant select(id,user_id,not_after) on auth.sessions to portal_ci_fresh_session_executor;
create policy fresh_session_lookup on auth.sessions for select to portal_ci_fresh_session_executor using(true);
grant create on schema bito_portal_private to portal_ci_fresh_session_executor;
alter function bito_portal_private.runtime_internal_session_exists(uuid,uuid) owner to portal_ci_fresh_session_executor;
alter function bito_portal_private.runtime_internal_session_exists(uuid,uuid) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_session_executor;
create role bito_portal_live_access nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_live_access;
create role bito_portal_receipt_reader nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_receipt_reader;
create role bito_portal_internal_history nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_internal_history;
create role bito_portal_account_admin nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_account_admin;
create role bito_portal_legal_admin nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_legal_admin;
create role bito_portal_mandate_admin nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_mandate_admin;
create role bito_portal_seller_worker nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_seller_worker;
create role bito_portal_internal_publication nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_internal_publication;
create role bito_portal_internal_followup nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_internal_followup;
create role bito_portal_brochure_generator nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_brochure_generator;
create role bito_portal_media_worker nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_media_worker;
create role bito_portal_mandate_task_worker nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_mandate_task_worker;
create role bito_portal_account_notification_worker nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_account_notification_worker;
create role bito_portal_mail_preview nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_mail_preview;
create role bito_portal_registration nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_registration;
create role bito_portal_offer_reader nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_offer_reader;
create role bito_portal_action_worker nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_action_worker;
create role bito_portal_preferences_worker nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_preferences_worker;
create role bito_portal_budget_worker nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_budget_worker;
create role bito_portal_terms_worker nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_terms_worker;
create role bito_portal_onboarding_worker nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to bito_portal_onboarding_worker;
grant execute on function bito_portal_private.runtime_v1_live_access(text,text,text) to bito_portal_live_access;
grant execute on function bito_portal_private.runtime_v1_own_receipts(text,text,text,uuid,uuid) to bito_portal_receipt_reader;
grant execute on function bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid) to bito_portal_internal_history;
grant execute on function bito_portal_private.runtime_agreement_history(uuid,jsonb) to bito_portal_internal_history;
grant execute on function bito_portal_private.runtime_internal_session_exists(uuid,uuid) to bito_portal_account_admin;
grant execute on function bito_portal_private.runtime_inbox_rows(uuid,uuid) to bito_portal_account_admin;
grant execute on function bito_portal_private.runtime_inbox_contacts(uuid,uuid,integer,text) to bito_portal_account_admin;
grant execute on function bito_portal_private.runtime_inbox_transition(uuid,uuid,integer,text) to bito_portal_account_admin;
grant execute on function bito_portal_private.runtime_onboarding_review_read(uuid,uuid) to bito_portal_account_admin;
grant execute on function bito_portal_private.runtime_reactivation_read(uuid,uuid) to bito_portal_account_admin;
grant execute on function bito_portal_private.runtime_request_onboarding_correction(uuid,jsonb) to bito_portal_account_admin;
grant execute on function bito_portal_private.runtime_onboarding_review_identity(uuid,uuid,integer) to bito_portal_account_admin;
grant execute on function bito_portal_private.runtime_reactivation_identity(uuid,uuid,integer) to bito_portal_account_admin;
grant execute on function bito_portal_private.runtime_approve_verified_source(uuid,jsonb,text) to bito_portal_account_admin;
grant execute on function bito_portal_private.runtime_reactivate_verified_source(uuid,jsonb,text) to bito_portal_account_admin;
grant execute on function bito_portal_private.runtime_contact_control_read(uuid,uuid,uuid) to bito_portal_account_admin;
grant execute on function bito_portal_private.runtime_contact_control(uuid,uuid,uuid,integer,boolean,text) to bito_portal_account_admin;
grant execute on function bito_portal_private.runtime_template_admin(uuid,jsonb) to bito_portal_legal_admin;
grant execute on function bito_portal_private.runtime_template_history(uuid,text) to bito_portal_legal_admin;
grant execute on function bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid) to bito_portal_legal_admin;
grant execute on function bito_portal_private.runtime_platform_activation_status(uuid) to bito_portal_legal_admin;
grant execute on function bito_portal_private.runtime_activate_platform_document(uuid,uuid,uuid,text) to bito_portal_legal_admin;
grant execute on function bito_portal_private.runtime_object_config(uuid,jsonb) to bito_portal_legal_admin;
grant execute on function bito_portal_private.runtime_mandate_invites(uuid,jsonb,text) to bito_portal_mandate_admin;
grant execute on function bito_portal_private.runtime_seller_mandate_link(text,jsonb) to bito_portal_seller_worker;
grant execute on function bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb) to bito_portal_internal_publication;
grant execute on function bito_portal_private.runtime_interest_followups(uuid,jsonb) to bito_portal_internal_followup;
grant execute on function bito_portal_private.runtime_brochure_input(uuid,integer) to bito_portal_brochure_generator;
grant execute on function bito_portal_private.runtime_brochure_image(uuid,integer,uuid,text) to bito_portal_brochure_generator;
grant execute on function bito_portal_private.runtime_store_brochure(uuid,integer,uuid,text,bytea) to bito_portal_brochure_generator;
grant execute on function bito_portal_private.runtime_claim_brochure_job() to bito_portal_brochure_generator;
grant execute on function bito_portal_private.runtime_finish_brochure_job(uuid,integer,uuid) to bito_portal_brochure_generator;
grant execute on function bito_portal_private.runtime_media_source(uuid,uuid,integer,text,uuid) to bito_portal_media_worker;
grant execute on function bito_portal_private.runtime_store_prepared_media(uuid,uuid,integer,text,uuid,jsonb,text,bytea) to bito_portal_media_worker;
grant execute on function bito_portal_private.sweep_mandate_renewal_tasks(uuid,integer) to bito_portal_mandate_task_worker;
grant execute on function bito_portal_private.sync_account_review_notifications(uuid,integer) to bito_portal_account_notification_worker;
grant execute on function bito_portal_private.preview_offer_mail_key(text,text,text,text,uuid) to bito_portal_mail_preview;
grant execute on function bito_portal_private.runtime_account_status(text,text) to bito_portal_registration;
grant execute on function bito_portal_private.runtime_v1_offer_page(text,text,text,uuid,integer) to bito_portal_offer_reader;
grant execute on function bito_portal_private.runtime_v1_offer_detail(text,text,text,uuid) to bito_portal_offer_reader;
grant execute on function bito_portal_private.runtime_v1_media(text,text,text,uuid,integer,uuid) to bito_portal_offer_reader;
grant execute on function bito_portal_private.runtime_v1_brochure(text,text,text,uuid,integer) to bito_portal_offer_reader;
grant execute on function bito_portal_private.runtime_v1_action(text,text,text,jsonb) to bito_portal_action_worker;
grant execute on function bito_portal_private.runtime_offer_email_preferences(text,text,text,jsonb) to bito_portal_preferences_worker;
grant execute on function bito_portal_private.consume_request_budget(text,text) to bito_portal_budget_worker;
grant execute on function bito_portal_private.runtime_v1_terms(text,text,text,text,jsonb) to bito_portal_terms_worker;
grant execute on function bito_portal_private.runtime_onboarding_nda(text,text,jsonb) to bito_portal_onboarding_worker;
create temp table fresh_transport_review on commit drop as
WITH expected(role,signature) AS (VALUES
 ('bito_portal_live_access','bito_portal_private.runtime_v1_live_access(text,text,text)'),
 ('bito_portal_receipt_reader','bito_portal_private.runtime_v1_own_receipts(text,text,text,uuid,uuid)'),
 ('bito_portal_internal_history','bito_portal_private.runtime_relation_receipts(uuid,uuid,uuid,uuid)'),
 ('bito_portal_internal_history','bito_portal_private.runtime_agreement_history(uuid,jsonb)'),
 ('bito_portal_account_admin','bito_portal_private.runtime_internal_session_exists(uuid,uuid)'),
 ('bito_portal_account_admin','bito_portal_private.runtime_inbox_rows(uuid,uuid)'),
 ('bito_portal_account_admin','bito_portal_private.runtime_inbox_contacts(uuid,uuid,integer,text)'),
 ('bito_portal_account_admin','bito_portal_private.runtime_inbox_transition(uuid,uuid,integer,text)'),
 ('bito_portal_account_admin','bito_portal_private.runtime_onboarding_review_read(uuid,uuid)'),
 ('bito_portal_account_admin','bito_portal_private.runtime_reactivation_read(uuid,uuid)'),
 ('bito_portal_account_admin','bito_portal_private.runtime_request_onboarding_correction(uuid,jsonb)'),
 ('bito_portal_account_admin','bito_portal_private.runtime_onboarding_review_identity(uuid,uuid,integer)'),
 ('bito_portal_account_admin','bito_portal_private.runtime_reactivation_identity(uuid,uuid,integer)'),
 ('bito_portal_account_admin','bito_portal_private.runtime_approve_verified_source(uuid,jsonb,text)'),
 ('bito_portal_account_admin','bito_portal_private.runtime_reactivate_verified_source(uuid,jsonb,text)'),
 ('bito_portal_account_admin','bito_portal_private.runtime_contact_control_read(uuid,uuid,uuid)'),
 ('bito_portal_account_admin','bito_portal_private.runtime_contact_control(uuid,uuid,uuid,integer,boolean,text)'),
 ('bito_portal_legal_admin','bito_portal_private.runtime_template_admin(uuid,jsonb)'),
 ('bito_portal_legal_admin','bito_portal_private.runtime_template_history(uuid,text)'),
 ('bito_portal_legal_admin','bito_portal_private.runtime_document_release(uuid,text,integer,uuid,uuid)'),
 ('bito_portal_legal_admin','bito_portal_private.runtime_platform_activation_status(uuid)'),
 ('bito_portal_legal_admin','bito_portal_private.runtime_activate_platform_document(uuid,uuid,uuid,text)'),
 ('bito_portal_legal_admin','bito_portal_private.runtime_object_config(uuid,jsonb)'),
 ('bito_portal_mandate_admin','bito_portal_private.runtime_mandate_invites(uuid,jsonb,text)'),
 ('bito_portal_seller_worker','bito_portal_private.runtime_seller_mandate_link(text,jsonb)'),
 ('bito_portal_internal_publication','bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb)'),
 ('bito_portal_internal_followup','bito_portal_private.runtime_interest_followups(uuid,jsonb)'),
 ('bito_portal_brochure_generator','bito_portal_private.runtime_brochure_input(uuid,integer)'),
 ('bito_portal_brochure_generator','bito_portal_private.runtime_brochure_image(uuid,integer,uuid,text)'),
 ('bito_portal_brochure_generator','bito_portal_private.runtime_store_brochure(uuid,integer,uuid,text,bytea)'),
 ('bito_portal_brochure_generator','bito_portal_private.runtime_claim_brochure_job()'),
 ('bito_portal_brochure_generator','bito_portal_private.runtime_finish_brochure_job(uuid,integer,uuid)'),
 ('bito_portal_media_worker','bito_portal_private.runtime_media_source(uuid,uuid,integer,text,uuid)'),
 ('bito_portal_media_worker','bito_portal_private.runtime_store_prepared_media(uuid,uuid,integer,text,uuid,jsonb,text,bytea)'),
 ('bito_portal_mandate_task_worker','bito_portal_private.sweep_mandate_renewal_tasks(uuid,integer)'),
 ('bito_portal_account_notification_worker','bito_portal_private.sync_account_review_notifications(uuid,integer)'),
 ('bito_portal_mail_preview','bito_portal_private.preview_offer_mail_key(text,text,text,text,uuid)'),
 ('bito_portal_registration','bito_portal_private.runtime_account_status(text,text)'),
 ('bito_portal_offer_reader','bito_portal_private.runtime_v1_offer_page(text,text,text,uuid,integer)'),
 ('bito_portal_offer_reader','bito_portal_private.runtime_v1_offer_detail(text,text,text,uuid)'),
 ('bito_portal_offer_reader','bito_portal_private.runtime_v1_media(text,text,text,uuid,integer,uuid)'),
 ('bito_portal_offer_reader','bito_portal_private.runtime_v1_brochure(text,text,text,uuid,integer)'),
 ('bito_portal_action_worker','bito_portal_private.runtime_v1_action(text,text,text,jsonb)'),
 ('bito_portal_preferences_worker','bito_portal_private.runtime_offer_email_preferences(text,text,text,jsonb)'),
 ('bito_portal_budget_worker','bito_portal_private.consume_request_budget(text,text)'),
 ('bito_portal_terms_worker','bito_portal_private.runtime_v1_terms(text,text,text,text,jsonb)'),
 ('bito_portal_onboarding_worker','bito_portal_private.runtime_onboarding_nda(text,text,jsonb)')
), resolved AS (SELECT e.*,to_regprocedure(signature)::oid fn FROM expected e),
transport AS (SELECT * FROM pg_roles WHERE left(rolname::text,12)='bito_portal_'),
actual AS (SELECT r.rolname::text role,p.oid fn FROM transport r CROSS JOIN pg_proc p
 WHERE p.pronamespace=to_regnamespace('bito_portal_private') AND has_function_privilege(r.oid,p.oid,'EXECUTE')),
missing AS (SELECT e.role,e.signature FROM resolved e LEFT JOIN actual a USING(role,fn) WHERE a.fn IS NULL),
extra AS (SELECT a.role,a.fn::regprocedure::text AS signature FROM actual a LEFT JOIN resolved e USING(role,fn) WHERE e.fn IS NULL),
checks AS (
 SELECT (SELECT count(*) FROM expected) expected_grants,(SELECT count(*) FROM actual) actual_grants,
 (SELECT count(DISTINCT role) FROM expected) expected_roles,(SELECT count(*) FROM transport) actual_roles,
 (SELECT count(*) FROM missing) missing_grants,(SELECT count(*) FROM extra) extra_grants,
 (SELECT count(*) FROM transport WHERE rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit) unsafe_roles,
 (SELECT count(*) FROM pg_auth_members a WHERE a.member IN(SELECT oid FROM transport)) memberships,
 (SELECT count(*) FROM transport t CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN ('public','auth','storage','bito_portal_private','bito_connect_auth') AND c.relkind IN ('r','p','v','m','f')
 AND (has_table_privilege(t.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 OR has_any_column_privilege(t.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) direct_table_grants,
 (SELECT count(*) FROM transport t CROSS JOIN pg_namespace n WHERE n.nspname IN ('public','auth','storage','bito_portal_private','bito_connect_auth') AND has_schema_privilege(t.oid,n.oid,'CREATE')) schema_create,
 (SELECT count(*) FROM actual a JOIN pg_proc p ON p.oid=a.fn WHERE NOT p.prosecdef OR NOT coalesce('search_path=""'=ANY(p.proconfig),false)) unsafe_function_mode,
 (SELECT count(*) FROM pg_proc p WHERE p.pronamespace=to_regnamespace('bito_portal_private') AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR has_function_privilege('service_role',p.oid,'EXECUTE'))) client_execute,
 (SELECT count(*) FROM pg_class c WHERE c.relnamespace=to_regnamespace('bito_portal_private') AND c.relkind IN ('r','p') AND NOT c.relrowsecurity) missing_rls
)
SELECT *,expected_grants=actual_grants AND expected_roles=actual_roles AND missing_grants=0 AND extra_grants=0 AND unsafe_roles=0 AND memberships=0 AND direct_table_grants=0 AND schema_create=0 AND unsafe_function_mode=0 AND client_execute=0 AND missing_rls=0 AND to_regnamespace('bito_portal_private') IS NOT NULL AS closed_acl_pass,
 (SELECT coalesce(jsonb_agg(to_jsonb(missing)),'[]') FROM missing) missing,
 (SELECT coalesce(jsonb_agg(to_jsonb(extra)),'[]') FROM extra) extra,
 false AS release_approved FROM checks;
do $verify$
begin
 if not exists(select 1 from fresh_transport_review where closed_acl_pass and not release_approved) then raise exception 'Fresh transport ACL mismatch: %',(select to_jsonb(t) from fresh_transport_review t);end if;
end $verify$;
insert into auth.sessions(id,user_id,not_after) values
 ('b1800000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',now()+interval '1 hour'),
 ('b1800000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001',now()-interval '1 hour');
set local role bito_portal_account_admin;
do $session_test$
begin
 if not bito_portal_private.runtime_internal_session_exists('00000000-0000-4000-8000-000000000001','b1800000-0000-4000-8000-000000000001')
 or bito_portal_private.runtime_internal_session_exists('00000000-0000-4000-8000-000000000002','b1800000-0000-4000-8000-000000000001')
 or bito_portal_private.runtime_internal_session_exists('00000000-0000-4000-8000-000000000001','b1800000-0000-4000-8000-000000000002')
 or bito_portal_private.runtime_internal_session_exists('00000000-0000-4000-8000-000000000001',null)
 or has_any_column_privilege(current_user,'auth.sessions','SELECT')
 then raise exception 'Restricted session facade failed';end if;
end $session_test$;
reset role;
select 'PASS: fresh closed transport roles and restricted internal session facade' as result;
