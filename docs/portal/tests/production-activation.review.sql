-- Review-only extension for the disposable combined closed install.
-- Not a production migration. Does not enable the platform or create credentials.
do $guard$
begin
 if current_database()<>'portal_ci' or current_user<>'postgres'
 or to_regnamespace('bito_portal_private') is null
 or (select count(*) from pg_roles where left(rolname::text,12)='bito_portal_')<>21
 or exists(select 1 from pg_roles where left(rolname::text,12)='bito_portal_' and rolcanlogin)
 or exists(select 1 from bito_portal_private.settings where enabled or external_issuer is not null)
 or not exists(select 1 from pg_roles where rolname='portal_ci_fresh_account_executor' and not rolcanlogin)
 then raise exception 'Requires closed disposable installation';end if;
end $guard$;
create role portal_ci_fresh_activation_executor nologin noinherit nobypassrls nocreatedb nocreaterole noreplication;
create role bito_portal_production_gate nologin noinherit nobypassrls nocreatedb nocreaterole noreplication connection limit 2;
grant usage on schema bito_portal_private to portal_ci_fresh_activation_executor,bito_portal_production_gate;
grant select(singleton,enabled,external_issuer) on bito_portal_private.settings to portal_ci_fresh_activation_executor;
create policy production_gate_settings_read on bito_portal_private.settings for select to portal_ci_fresh_activation_executor using(singleton);
create function bito_portal_private.runtime_production_activation(p_issuer text)
returns boolean language sql stable security definer set search_path='' as $gate$
 select coalesce(p_issuer ~ '^https://[a-z0-9]{20}[.]supabase[.]co/auth/v1$' and
 exists(select 1 from bito_portal_private.settings s where s.singleton and s.enabled and s.external_issuer=p_issuer),false)
$gate$;
revoke all on function bito_portal_private.runtime_production_activation(text) from public,anon,authenticated,service_role;
grant create on schema bito_portal_private to portal_ci_fresh_activation_executor;
alter function bito_portal_private.runtime_production_activation(text) owner to portal_ci_fresh_activation_executor;
revoke create on schema bito_portal_private from portal_ci_fresh_activation_executor;
grant execute on function bito_portal_private.runtime_production_activation(text) to bito_portal_production_gate;
do $acl$
declare r oid:=(select oid from pg_roles where rolname='bito_portal_production_gate');
begin
 if (select count(*) from pg_proc p where p.pronamespace='bito_portal_private'::regnamespace and has_function_privilege(r,p.oid,'EXECUTE'))<>1
 or exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','auth','storage','bito_portal_private') and c.relkind in ('r','p','v','m','f') and (has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(r,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 or exists(select 1 from pg_auth_members where member=r)
 or exists(select 1 from pg_roles where oid=r and (rolcanlogin or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb or rolinherit or rolreplication))
 or exists(select 1 from pg_proc p where p.oid='bito_portal_private.runtime_production_activation(text)'::regprocedure and (not p.prosecdef or not coalesce('search_path=""'=any(p.proconfig),false) or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE') or has_function_privilege('service_role',p.oid,'EXECUTE')))
 or has_function_privilege('bito_portal_budget_worker','bito_portal_private.runtime_production_activation(text)','EXECUTE')
 then raise exception 'Activation gate ACL mismatch';end if;
end $acl$;
set local role bito_portal_production_gate;
do $closed$
begin
 if bito_portal_private.runtime_production_activation('https://abcdefghijklmnopqrst.supabase.co/auth/v1') is distinct from false
 or bito_portal_private.runtime_production_activation(null) is distinct from false then raise exception 'Gate initially open';end if;
end $closed$;
reset role;
-- Explicitly simulated transition inside the disposable enclosing rollback.
update bito_portal_private.settings set enabled=true,external_issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1' where singleton;
set local role bito_portal_production_gate;
do $open$
begin
 if bito_portal_private.runtime_production_activation('https://abcdefghijklmnopqrst.supabase.co/auth/v1') is distinct from true
 or bito_portal_private.runtime_production_activation('https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1') is distinct from false
 or bito_portal_private.runtime_production_activation(null) is distinct from false then raise exception 'Activation issuer mismatch';end if;
end $open$;
reset role;
update bito_portal_private.settings set enabled=false,external_issuer=null where singleton;
set local role bito_portal_production_gate;
do $reclosed$
begin
 if bito_portal_private.runtime_production_activation('https://abcdefghijklmnopqrst.supabase.co/auth/v1') is distinct from false then raise exception 'Gate failed to close';end if;
end $reclosed$;
reset role;
select 'PASS: independent production activation gate, exact issuer, close/reopen/close, no direct data grants' as result;
