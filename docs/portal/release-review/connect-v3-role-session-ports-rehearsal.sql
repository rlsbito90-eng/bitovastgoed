-- ROLLBACK ONLY. Separate fixed-kind session entrypoints for the existing staging roles.
-- No login activation, participant creation, actual provider request or production query.
do $probe$
declare
  kind text; r record; fn regprocedure; checks int:=0; denied int:=0;
  before_hash text; after_hash text;
begin
 if current_user<>'postgres' or session_user<>'postgres'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='omdxaxicsolspjzbsjfb' and not runtime_enabled and external_issuer='https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1')
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or (select count(*) from pg_roles where rolname in ('bito_v3_seller_exec','bito_v3_admin_exec','bito_v3_scan_exec','bito_v3_transfer_exec') and not rolcanlogin and not rolbypassrls and not rolsuper)<>4
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%' and rolcanlogin)
 or exists(select 1 from bito_v3_session_review.participants)
 or not exists(select 1 from pg_proc where oid='bito_v3_session_review.session_exists(text,text,uuid,uuid)'::regprocedure and prosecdef and proowner=(select oid from pg_roles where rolname='bito_v3_session_owner'))
 or exists(select 1 from pg_roles pr where rolname like 'bito_v3_%' and rolname<>'bito_v3_session_owner' and has_function_privilege(pr.oid,'bito_v3_session_review.session_exists(text,text,uuid,uuid)'::regprocedure,'EXECUTE'))
 or to_regprocedure('bito_v3_session_review.seller_session_exists(uuid,uuid)') is not null
 or to_regprocedure('bito_v3_session_review.admin_session_exists(uuid,uuid)') is not null
 or seller_v3_review.pilot_open() then raise exception 'Sealed role session prerequisites failed';end if;
 select md5(string_agg(x,'|' order by x)) into before_hash from (
 select p.oid::text||':'||pg_get_functiondef(p.oid)||':'||p.proowner::text||':'||coalesce(p.proacl::text,'') x from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('bito_v3_session_review','seller_v3_review')
 union all select nspname||':'||coalesce(nspacl::text,'') from pg_namespace where nspname='bito_v3_session_review'
 ) a;
 begin
  grant create on schema bito_v3_session_review to bito_v3_session_owner;
  foreach kind in array array['seller','admin'] loop
   execute format($ddl$
    create function bito_v3_session_review.%I(p_subject uuid,p_session uuid)
    returns boolean language sql stable security definer set search_path='' as $fn$
      select case when session_user::text=%L and current_setting('role',true)=%L
      then bito_v3_session_review.session_exists(%L,'https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1',p_subject,p_session) else false end
    $fn$
   $ddl$,kind||'_session_exists','bito_v3_'||kind||'_login','bito_v3_'||kind||'_exec',kind);
   execute format('alter function bito_v3_session_review.%I(uuid,uuid) owner to bito_v3_session_owner',kind||'_session_exists');
   execute format('revoke all on function bito_v3_session_review.%I(uuid,uuid) from public,anon,authenticated,service_role',kind||'_session_exists');
   execute format('grant usage on schema bito_v3_session_review to %I','bito_v3_'||kind||'_exec');
   execute format('grant execute on function bito_v3_session_review.%I(uuid,uuid) to %I',kind||'_session_exists','bito_v3_'||kind||'_exec');
  end loop;
  revoke create on schema bito_v3_session_review from bito_v3_session_owner;
  for r in select name from (values('bito_v3_seller_exec'),('bito_v3_admin_exec'),('bito_v3_scan_exec'),('bito_v3_transfer_exec'),('bito_v3_seller_login'),('bito_v3_admin_login'),('bito_v3_scan_login'),('bito_v3_transfer_login'),('anon'),('authenticated'),('service_role')) v(name) loop
   foreach kind in array array['seller','admin'] loop
    fn:=to_regprocedure('bito_v3_session_review.'||kind||'_session_exists(uuid,uuid)');
    if has_function_privilege(r.name,fn,'EXECUTE') is distinct from (r.name='bito_v3_'||kind||'_exec') then raise exception 'Role session permission mismatch: % %',r.name,kind;end if;
    checks:=checks+1;
   end loop;
   if has_function_privilege(r.name,'bito_v3_session_review.session_exists(text,text,uuid,uuid)'::regprocedure,'EXECUTE')
    or has_function_privilege(r.name,'bito_portal_private.runtime_internal_session_exists(uuid,uuid)'::regprocedure,'EXECUTE')
    or has_table_privilege(r.name,'bito_v3_session_review.participants','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    then raise exception 'Unexpected generic session access: %',r.name;end if;
   denied:=denied+1;
  end loop;
  if bito_v3_session_review.seller_session_exists('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002') is distinct from false
  or bito_v3_session_review.admin_session_exists('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002') is distinct from false
  or seller_v3_review.pilot_open() then raise exception 'Closed identity gate mismatch';end if;
  raise exception using errcode='PZ010',message='Intentional role-session rollback';
 exception when sqlstate 'PZ010' then null;
 end;
 select md5(string_agg(x,'|' order by x)) into after_hash from (
 select p.oid::text||':'||pg_get_functiondef(p.oid)||':'||p.proowner::text||':'||coalesce(p.proacl::text,'') x from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('bito_v3_session_review','seller_v3_review')
 union all select nspname||':'||coalesce(nspacl::text,'') from pg_namespace where nspname='bito_v3_session_review'
 ) a;
 if before_hash is distinct from after_hash or seller_v3_review.pilot_open() then raise exception 'Session port rollback mismatch';end if;
 perform set_config('bito.v3_role_session_ports',jsonb_build_object('status','PASS_ROLLED_BACK','role_function_checks',checks,'generic_access_denied_roles',denied,'nonruntime_identity_denials',2,'fingerprint_match',true,'live_login_tested',false)::text,true);
end $probe$;
select current_setting('bito.v3_role_session_ports',true) result;
