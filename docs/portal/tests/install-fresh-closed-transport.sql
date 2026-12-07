-- Disposable rehearsal ONLY. No production authorization or credentials.
-- Run after all fresh executor ACLs have been installed in the existing rollback.
do $guard$
begin
 if current_database()<>'portal_ci' or current_user<>'postgres'
 or not exists(select 1 from pg_roles where rolname='portal_ci_fresh_account_executor' and not rolcanlogin)
 or exists(select 1 from pg_roles where left(rolname::text,12)='bito_portal_')
 then raise exception 'Not a clean disposable transport rehearsal';end if;
end $guard$;
-- Match the previously verified managed Supabase session facade exactly.
-- auth.sessions is provider-owned in production: no GRANT, policy, owner,
-- or RLS change to auth objects. The single static boolean function keeps
-- its existing installer owner (postgres). This is an explicit, narrow
-- SECURITY DEFINER exception, not an unrestricted auth-data reader.
do $session_guard$
declare f pg_proc%rowtype;
begin
 select * into strict f from pg_proc where oid='bito_portal_private.runtime_internal_session_exists(uuid,uuid)'::regprocedure;
 if pg_get_userbyid(f.proowner)<>current_user or f.prorettype<>'boolean'::regtype
 or f.prolang<>(select oid from pg_language where lanname='sql')
 or f.provolatile<>'s' or f.prosecdef or f.proconfig is distinct from array['search_path=""']
 or trim(f.prosrc,E' \n\r\t')<>'select exists(select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user and (s.not_after is null or s.not_after>now()))'
 or not has_schema_privilege(current_user,'auth','USAGE')
 or not has_table_privilege(current_user,'auth.sessions','SELECT')
 or not exists(select 1 from pg_roles where rolname=current_user and (rolsuper or rolbypassrls))
 then raise exception 'Unexpected managed session facade or installer';end if;
end $session_guard$;
alter function bito_portal_private.runtime_internal_session_exists(uuid,uuid) security definer;
revoke all on function bito_portal_private.runtime_internal_session_exists(uuid,uuid) from public,anon,authenticated,service_role;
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
