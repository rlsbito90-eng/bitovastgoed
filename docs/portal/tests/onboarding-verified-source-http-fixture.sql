\set ON_ERROR_STOP on
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
insert into bito_portal_private.accounts(id,identity_issuer,identity_subject) values('20000000-0000-4000-8000-000000000196','https://abcdefghijklmnopqrst.supabase.co/auth/v1','synthetic-verified-source-http');
insert into bito_portal_private.access_events(account_id,event_type,account_revision,new_status) values('20000000-0000-4000-8000-000000000196','aanvraag',0,'in_beoordeling');
alter role portal_ci_live_access_worker login password 'fixture_live_access_only';
-- Synthetic auth session model. Production requires the actual external provider
-- database, not the CRM database. Only a boolean is exposed to the worker.
create schema bito_connect_auth;
create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade);
alter table auth.sessions enable row level security;
create role portal_ci_session_executor nologin noinherit nobypassrls;
create role portal_ci_session_worker nologin noinherit nobypassrls;
grant usage on schema auth,bito_connect_auth to portal_ci_session_executor;
grant usage on schema bito_connect_auth to portal_ci_session_worker;
grant select(id,user_id) on auth.sessions to portal_ci_session_executor;
create policy session_executor_read on auth.sessions for select to portal_ci_session_executor using(true);
create function bito_connect_auth.session_exists(p_subject uuid,p_session uuid)
returns boolean language sql stable security definer set search_path='' as $session$
 select exists(select 1 from auth.sessions s where s.id=p_session and s.user_id=p_subject)
$session$;
grant create on schema bito_connect_auth to portal_ci_session_executor;
alter function bito_connect_auth.session_exists(uuid,uuid) owner to portal_ci_session_executor;
revoke create on schema bito_connect_auth from portal_ci_session_executor;
revoke all on function bito_connect_auth.session_exists(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function bito_connect_auth.session_exists(uuid,uuid) to portal_ci_session_worker;
-- Verify exact user-session binding, deletion and isolated role permissions.
insert into auth.sessions values('30000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003');
do $test$
begin
 if not bito_connect_auth.session_exists('00000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000001') then raise exception 'Active session denied';end if;
 if bito_connect_auth.session_exists('00000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001') then raise exception 'Wrong user accepted';end if;
 if has_function_privilege('authenticated','bito_connect_auth.session_exists(uuid,uuid)','EXECUTE') or has_table_privilege('portal_ci_session_worker','auth.sessions','SELECT,INSERT,UPDATE,DELETE') or has_schema_privilege('portal_ci_session_worker','auth','USAGE') then raise exception 'Session privilege bypass';end if;
 delete from auth.sessions where id='30000000-0000-4000-8000-000000000001';
 if bito_connect_auth.session_exists('00000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000001') then raise exception 'Removed session accepted';end if;
end $test$;
commit;
