-- Sealed staging installation derived from successful f4d4de6d0b56e492632f1e32cbf07320dabc774a. No auth rows or live users changed.
-- Reuse existing narrow session existence predicate; never grant direct auth table access.
do $rehearsal$
declare
  owner_name constant text := 'bito_v3_session_owner';
  existing_helper constant regprocedure := 'bito_portal_private.runtime_internal_session_exists(uuid,uuid)'::regprocedure;
  before_acl text; after_acl text; checks int:=0;
begin
  if current_user<>'postgres' or session_user<>'postgres'
    or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='omdxaxicsolspjzbsjfb' and external_issuer='https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1' and not runtime_enabled)
    or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
    or exists(select 1 from pg_roles where rolname=owner_name or (rolname like 'bito_v3_%' and (rolcanlogin or rolbypassrls or rolsuper or rolinherit)))
    or exists(select 1 from pg_roles r where r.rolname like 'bito_v3_%' and has_function_privilege(r.oid,existing_helper,'EXECUTE'))
    or exists(select 1 from seller_v3_review.accounts) or exists(select 1 from seller_v3_review.applications)
    or exists(select 1 from pg_namespace where nspname='bito_v3_session_review')
    or not exists(select 1 from pg_proc where oid=existing_helper and prosecdef and proowner=(select oid from pg_roles where rolname='postgres') and proconfig @> array['search_path=""'])
    then raise exception 'Sealed session prerequisite failed';end if;
  select proacl::text into before_acl from pg_proc where oid=existing_helper;
  begin
    create role bito_v3_session_owner nologin noinherit nocreaterole nocreatedb nosuperuser nobypassrls noreplication;
    grant bito_v3_session_owner to postgres with set true, inherit true;
    create schema bito_v3_session_review;
    revoke all on schema bito_v3_session_review from public,anon,authenticated,service_role;
    grant usage,create on schema bito_v3_session_review to bito_v3_session_owner;
    grant usage on schema bito_portal_private to bito_v3_session_owner;
    grant execute on function bito_portal_private.runtime_internal_session_exists(uuid,uuid) to bito_v3_session_owner;
    create table bito_v3_session_review.participants(
       kind text not null check(kind in ('seller','admin')),
       user_id uuid not null,
       enabled boolean not null default false,
       primary key(kind,user_id),
       unique(user_id)
    );
    alter table bito_v3_session_review.participants enable row level security;
    alter table bito_v3_session_review.participants owner to bito_v3_session_owner;
    create function bito_v3_session_review.session_exists(p_kind text,p_issuer text,p_user uuid,p_session uuid)
    returns boolean language plpgsql stable security definer set search_path='' as $fn$
    begin
      if p_kind is null or p_kind not in ('seller','admin') or p_issuer is distinct from 'https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1' or p_user is null or p_session is null then return false;end if;
      if not exists(select 1 from bito_v3_session_review.participants where kind=p_kind and user_id=p_user and enabled) then return false;end if;
      return coalesce(bito_portal_private.runtime_internal_session_exists(p_user,p_session),false);
    end $fn$;
    alter function bito_v3_session_review.session_exists(text,text,uuid,uuid) owner to bito_v3_session_owner;
    revoke all on function bito_v3_session_review.session_exists(text,text,uuid,uuid) from public,anon,authenticated,service_role;
    revoke create on schema bito_v3_session_review from bito_v3_session_owner;
    -- Test the allowlist with a fabricated subject; do not allowlist real identities.
    insert into bito_v3_session_review.participants(kind,user_id,enabled) values('seller','00000000-0000-4000-8000-000000000001',true);
    if bito_v3_session_review.session_exists('seller','https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002') is distinct from false then raise exception 'Nonexistent session accepted';end if;checks:=checks+1;
    if bito_v3_session_review.session_exists('admin','https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002') is distinct from false then raise exception 'Wrong participant kind accepted';end if;checks:=checks+1;
    if bito_v3_session_review.session_exists('seller','https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002') is distinct from false then raise exception 'Default issuer accepted';end if;checks:=checks+1;
    if bito_v3_session_review.session_exists('seller','https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1',null,null) is distinct from false then raise exception 'Null identity accepted';end if;checks:=checks+1;
    update bito_v3_session_review.participants set enabled=false;
    if bito_v3_session_review.session_exists('seller','https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002') is distinct from false then raise exception 'Disabled participant accepted';end if;checks:=checks+1;
    if exists(select 1 from pg_roles where rolname=owner_name and (rolcanlogin or rolbypassrls or rolsuper or rolinherit))
    or exists(select 1 from pg_auth_members m where m.member=(select oid from pg_roles where rolname=owner_name) or (m.roleid=(select oid from pg_roles where rolname=owner_name) and m.member<>(select oid from pg_roles where rolname='postgres')))
    or exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('auth','public','storage','bito_portal_private') and case when c.relkind in ('r','p','v','m','f') then (has_table_privilege(owner_name,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(owner_name,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')) else false end)
    or exists(select 1 from (values('anon'),('authenticated'),('service_role')) r(name) where has_function_privilege(r.name,'bito_v3_session_review.session_exists(text,text,uuid,uuid)','EXECUTE') or has_schema_privilege(r.name,'bito_v3_session_review','USAGE'))
    or seller_v3_review.pilot_open() then raise exception 'Session boundary mismatch';end if;
    delete from bito_v3_session_review.participants where user_id='00000000-0000-4000-8000-000000000001' and kind='seller' and not enabled;
    if checks<>5 or exists(select 1 from bito_v3_session_review.participants)
    or exists(select 1 from pg_roles r where r.rolname like 'bito_v3_%' and r.rolname<>owner_name and (has_function_privilege(r.oid,existing_helper,'EXECUTE') or has_function_privilege(r.oid,'bito_v3_session_review.session_exists(text,text,uuid,uuid)','EXECUTE') or has_schema_privilege(r.oid,'bito_v3_session_review','USAGE')))
    then raise exception 'Sealed installation mismatch';end if;
  end;
  if seller_v3_review.pilot_open() then raise exception 'Runtime unexpectedly opened';end if;
end $rehearsal$;
