\set ON_ERROR_STOP on
begin;
do $guard$
begin
 if current_database()<>'portal_auth_ci' or to_regnamespace('auth') is not null or to_regnamespace('bito_portal_private') is not null then raise exception 'Not empty isolated auth fixture';end if;
end $guard$;
-- Synthetic session store, deliberately not a claim of real Supabase Auth.
create schema auth;
revoke all on schema auth from public;
create table auth.sessions(id uuid primary key,user_id uuid not null,not_after timestamptz);
insert into auth.sessions values('30000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003',now()+interval '1 hour');
create schema bito_connect_auth;
revoke all on schema bito_connect_auth from public;
create role portal_ci_external_session_executor nologin noinherit nobypassrls;
grant usage on schema auth,bito_connect_auth to portal_ci_external_session_executor;
grant select(id,user_id,not_after) on auth.sessions to portal_ci_external_session_executor;
create function bito_connect_auth.session_exists(p_user uuid,p_session uuid)
returns boolean language sql stable set search_path='' as $session$
 select exists(select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user and (s.not_after is null or s.not_after>now()))
$session$;
revoke all on function bito_connect_auth.session_exists(uuid,uuid) from public;
grant create on schema bito_connect_auth to portal_ci_external_session_executor;
alter function bito_connect_auth.session_exists(uuid,uuid) owner to portal_ci_external_session_executor;
alter function bito_connect_auth.session_exists(uuid,uuid) security definer;
revoke create on schema bito_connect_auth from portal_ci_external_session_executor;
commit;
