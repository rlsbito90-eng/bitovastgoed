-- REVIEW ONLY: execute solely after independent target confirmation and approval.
-- Target: CRM project vyjocdlwfxrblusfngfq, not external auth or staging.
-- This entire file MUST run on one connection with ON_ERROR_STOP and rollback.
\set ON_ERROR_STOP on
begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
set local createrole_self_grant='set,inherit';
do $guard$
begin
 if current_database()<>'postgres' or current_user<>'postgres' or session_user<>'postgres'
 or not exists(select 1 from pg_roles where rolname=current_user and not rolsuper and rolcreaterole and rolbypassrls)
 or current_setting('server_version_num')::integer not between 170000 and 179999
 or to_regnamespace('bito_portal_private') is null
 or (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='bito_portal_private' and c.relkind in ('r','p'))<>46
 or exists(select 1 from pg_roles where rolname like 'bito_portal_%' and rolcanlogin)
 or to_regclass('bito_portal_private.internal_request_budgets') is not null
 or to_regprocedure('bito_portal_private.consume_internal_request_budget(text)') is not null
 or exists(select 1 from pg_roles where rolname in ('bito_portal_internal_budget','bito_connect_exec_internal_budget'))
 or not exists(select 1 from pg_proc p where p.oid=to_regprocedure('bito_portal_private.consume_request_budget(text,text)') and p.prosecdef and pg_get_userbyid(p.proowner)='bito_connect_exec_budget_executor')
 or not exists(select 1 from pg_proc p where p.oid=to_regprocedure('bito_portal_private.runtime_internal_session_exists(uuid,uuid)'))
 then raise exception 'Unexpected production CRM baseline';end if;
end $guard$;
create temporary table internal_budget_before on commit drop as
select c.oid,c.relacl::text acl,c.relrowsecurity,c.relforcerowsecurity
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='bito_portal_private' and c.relkind in ('r','p');
create role bito_portal_internal_budget nologin noinherit nobypassrls nosuperuser nocreatedb nocreaterole noreplication;
create role bito_connect_exec_internal_budget nologin noinherit nobypassrls nosuperuser nocreatedb nocreaterole noreplication;
grant usage on schema bito_portal_private to bito_portal_internal_budget,bito_connect_exec_internal_budget;
create table bito_portal_private.internal_request_budgets(
 window_start timestamptz not null,
 client_key text not null check(client_key='*' or client_key~'^[a-f0-9]{64}$'),
 used integer not null check(used between 1 and 600),
 primary key(window_start,client_key)
);
alter table bito_portal_private.internal_request_budgets enable row level security;
alter table bito_portal_private.internal_request_budgets force row level security;
revoke all on bito_portal_private.internal_request_budgets from public,anon,authenticated,service_role,bito_portal_internal_budget;
grant select,insert,update,delete on bito_portal_private.internal_request_budgets to bito_connect_exec_internal_budget;
create policy internal_budget_executor on bito_portal_private.internal_request_budgets
 for all to bito_connect_exec_internal_budget using(true) with check(true);
-- Dedicated table and lock namespace; no caller-selected surface.
create function bito_portal_private.consume_internal_request_budget(p_client text)
returns boolean language plpgsql volatile security definer set search_path='' as $rate$
declare w timestamptz:=pg_catalog.date_trunc('minute',pg_catalog.statement_timestamp()); n integer;
begin
 if p_client is null or p_client !~ '^[a-f0-9]{64}$' then return false;end if;
 perform pg_catalog.pg_advisory_xact_lock(739132,4);
 if exists(select 1 from bito_portal_private.internal_request_budgets b where b.window_start=w and b.client_key=p_client and b.used>=120) then return false;end if;
 insert into bito_portal_private.internal_request_budgets as b(window_start,client_key,used)
 values(w,'*',1) on conflict(window_start,client_key)
 do update set used=b.used+1 where b.used<600 returning used into n;
 if not found then return false;end if;
 if n=1 then delete from bito_portal_private.internal_request_budgets where window_start<w-interval '10 minutes';end if;
 insert into bito_portal_private.internal_request_budgets as b(window_start,client_key,used)
 values(w,p_client,1) on conflict(window_start,client_key)
 do update set used=b.used+1 where b.used<120 returning used into n;
 if not found then raise exception 'internal_rate_admission_inconsistent';end if;
 return true;
end $rate$;
grant create on schema bito_portal_private to bito_connect_exec_internal_budget;
alter function bito_portal_private.consume_internal_request_budget(text) owner to bito_connect_exec_internal_budget;
revoke create on schema bito_portal_private from bito_connect_exec_internal_budget;
revoke all on function bito_portal_private.consume_internal_request_budget(text) from public,anon,authenticated,service_role;
grant execute on function bito_portal_private.consume_internal_request_budget(text) to bito_portal_internal_budget;
do $acl$
declare f oid:='bito_portal_private.consume_internal_request_budget(text)'::regprocedure;
 t oid:='bito_portal_private.internal_request_budgets'::regclass;
 worker oid:=(select oid from pg_roles where rolname='bito_portal_internal_budget');
 executor oid:=(select oid from pg_roles where rolname='bito_connect_exec_internal_budget');
begin
 if exists(select 1 from pg_roles where oid in (worker,executor) and (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb or rolreplication))
 or exists(select 1 from pg_auth_members where member in (worker,executor) or (roleid in (worker,executor) and member<>(select oid from pg_roles where rolname='postgres')))
 or not exists(select 1 from pg_proc where oid=f and proowner=executor and prosecdef and proconfig=array['search_path=""'])
 or not exists(select 1 from pg_class where oid=t and relrowsecurity and relforcerowsecurity)
 or exists(select 1 from pg_proc p cross join lateral aclexplode(p.proacl) a where p.oid=f and (a.grantee not in (worker,executor) or a.privilege_type<>'EXECUTE' or (a.grantee=worker and a.is_grantable)))
 or exists(select 1 from pg_class c cross join lateral aclexplode(c.relacl) a where c.oid=t and a.grantee not in (c.relowner,executor))
 or not has_function_privilege(worker,f,'EXECUTE')
 or has_table_privilege(worker,t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 or has_schema_privilege(worker,'bito_portal_private','CREATE')
 or has_schema_privilege(executor,'bito_portal_private','CREATE')
 or has_function_privilege(worker,'bito_portal_private.consume_request_budget(text,text)','EXECUTE')
 or has_function_privilege('bito_portal_budget_worker',f,'EXECUTE')
 or has_function_privilege('anon',f,'EXECUTE')
 or has_function_privilege('authenticated',f,'EXECUTE')
 or has_function_privilege('service_role',f,'EXECUTE')
 then raise exception 'Internal budget ACL mismatch';end if;
end $acl$;
set local role bito_portal_internal_budget;
do $test$
declare k text:=repeat('a',64); n int;
begin
 if bito_portal_private.consume_internal_request_budget(null)
 or bito_portal_private.consume_internal_request_budget('*')
 or bito_portal_private.consume_internal_request_budget('raw IP')
 then raise exception 'Malformed key accepted';end if;
 for n in 1..120 loop
  if not bito_portal_private.consume_internal_request_budget(k) then raise exception 'Client cap premature';end if;
 end loop;
 for n in 1..100 loop
  if bito_portal_private.consume_internal_request_budget(k) then raise exception 'Client cap exceeded';end if;
 end loop;
 for n in 1..480 loop
  if not bito_portal_private.consume_internal_request_budget(lpad(to_hex(n),64,'0')) then raise exception 'Aggregate cap premature';end if;
 end loop;
 if bito_portal_private.consume_internal_request_budget(repeat('b',64)) then raise exception 'Aggregate cap exceeded';end if;
 begin
  perform used from bito_portal_private.internal_request_budgets;
  raise exception 'Direct table read accepted';
 exception when insufficient_privilege then null;end;
 begin
  perform bito_portal_private.consume_request_budget('portal',k);
  raise exception 'External budget call accepted';
 exception when insufficient_privilege then null;end;
end $test$;
reset role;
do $verify$
begin
 if (select count(*) from bito_portal_private.internal_request_budgets)<>482
 or (select used from bito_portal_private.internal_request_budgets where client_key='*')<>600
 or (select sum(used) from bito_portal_private.internal_request_budgets where client_key<>'*')<>600
 then raise exception 'Internal budget accounting mismatch';end if;
end $verify$;
do $existing$
begin
 if exists(select 1 from internal_budget_before b left join pg_class c on c.oid=b.oid where c.oid is null or c.relacl::text is distinct from b.acl or c.relrowsecurity is distinct from b.relrowsecurity or c.relforcerowsecurity is distinct from b.relforcerowsecurity)
 or (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='bito_portal_private' and c.relkind in ('r','p'))<>47
 or exists(select 1 from pg_roles where rolname like 'bito_portal_%' and rolcanlogin)
 then raise exception 'Existing CRM boundary changed';end if;
end $existing$;
rollback;
do $rollback$
begin
 if to_regclass('bito_portal_private.internal_request_budgets') is not null
 or to_regprocedure('bito_portal_private.consume_internal_request_budget(text)') is not null
 or exists(select 1 from pg_roles where rolname in ('bito_portal_internal_budget','bito_connect_exec_internal_budget'))
 then raise exception 'Internal budget rollback incomplete';end if;
end $rollback$;
select 'PASS: production-target rehearsal rolled back; internal budget objects absent' as result;
