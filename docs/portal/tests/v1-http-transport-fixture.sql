\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' or not exists(select 1 from bito_portal_private.accounts where identity_subject='synthetic-verified-source-http') then raise exception 'Not disposable V1 fixture';end if;end $guard$;
-- Ephemeral generated CI-only credentials, never a production credential.
\getenv offer_password PORTAL_CI_OFFER_PASSWORD
\getenv action_password PORTAL_CI_ACTION_PASSWORD
\getenv contact_password PORTAL_CI_CONTACT_PASSWORD
\getenv session_password PORTAL_CI_SESSION_PASSWORD
select format('alter role portal_ci_v1_offer_reader login password %L', :'offer_password') \gexec
select format('alter role portal_ci_v1_action_worker login password %L', :'action_password') \gexec
select format('alter role portal_ci_contact_control_worker login password %L', :'contact_password') \gexec
select format('alter role portal_ci_session_worker login password %L', :'session_password') \gexec
insert into auth.sessions values('30000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003');
-- The V1 transport integration now generates the actual versioned brochure
-- through the existing restricted generation worker, not a header-only stub.
commit;
