\set ON_ERROR_STOP on
begin;
do $guard$
begin
 if current_database()<>'portal_ci' or to_regnamespace('bito_portal_private') is null or to_regclass('auth.sessions') is not null or to_regnamespace('bito_connect_auth') is not null then raise exception 'Unexpected disposable CRM session fixture';end if;
end $guard$;
create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id),not_after timestamptz);
revoke all on auth.sessions from public,anon,authenticated,service_role;
insert into auth.sessions values('30000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',now()+interval '1 hour');
create role portal_ci_fresh_crm_session_executor nologin noinherit nobypassrls;
grant usage on schema auth,bito_portal_private to portal_ci_fresh_crm_session_executor;
grant select(id,user_id,not_after) on auth.sessions to portal_ci_fresh_crm_session_executor;
create function bito_portal_private.runtime_internal_session_exists(p_user uuid,p_session uuid)
returns boolean language sql stable set search_path='' as $session$
 select exists(select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user and (s.not_after is null or s.not_after>now()))
$session$;
revoke all on function bito_portal_private.runtime_internal_session_exists(uuid,uuid) from public,anon,authenticated,service_role;
grant create on schema bito_portal_private to portal_ci_fresh_crm_session_executor;
alter function bito_portal_private.runtime_internal_session_exists(uuid,uuid) owner to portal_ci_fresh_crm_session_executor;
alter function bito_portal_private.runtime_internal_session_exists(uuid,uuid) security definer;
revoke create on schema bito_portal_private from portal_ci_fresh_crm_session_executor;
grant execute on function bito_portal_private.runtime_internal_session_exists(uuid,uuid) to portal_ci_fresh_account_ingress;
commit;
