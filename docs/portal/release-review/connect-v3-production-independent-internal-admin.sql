-- Separate internal CRM administration from external registration and workers.
-- No activation, logins or credentials. Default rollback. The original
-- immutable external runtime seal remains untouched.
do $install$
declare mode text:=coalesce(nullif(current_setting('bito.v3_internal_admin_mode',true),''),'rollback');
 status text; n int:=0; probe boolean; entry record; owner_oid oid:=(select oid from pg_roles where rolname='bito_connect_v3_closed_owner');
begin
 if mode not in ('rollback','install') or current_user<>'postgres' or session_user<>'postgres'
 or current_setting('bito.v3_target_project',true) is distinct from 'vyjocdlwfxrblusfngfq'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='vyjocdlwfxrblusfngfq' and external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1' and not runtime_enabled)
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or not exists(select 1 from bito_portal_private.settings where singleton and not enabled)
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%' and rolcanlogin)
 or exists(select 1 from pg_attribute where attrelid='seller_v3_review.pilot_control'::regclass and attname='internal_admin_enabled' and not attisdropped)
 or to_regprocedure('seller_v3_review.internal_admin_open()') is not null
 or (select count(*) from pg_policy where polname like 'bito_v3_sealed_%')<>50
 or (select count(*) from pg_policy where polname like 'bito_v3_sealed_%' and polroles=array[owner_oid] and (polqual is null or pg_get_expr(polqual,polrelid)='false') and (polwithcheck is null or pg_get_expr(polwithcheck,polrelid)='false'))<>50
 or (select count(*) from pg_policy where polname like 'bito_v3_operational_%')<>50
 then raise exception 'Independent internal administration prerequisites failed';end if;
 begin
  alter table seller_v3_review.pilot_control add column internal_admin_enabled boolean not null default false;
  create function seller_v3_review.internal_admin_open() returns boolean language sql stable security definer set search_path='' as $fn$
   select coalesce(session_user::text='bito_v3_admin_login'
    and current_setting('role',true)='bito_v3_admin_exec'
    and exists(select 1 from seller_v3_review.pilot_control c where c.singleton
      and c.staging_ref='vyjocdlwfxrblusfngfq'
      and c.external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1'
      and c.internal_admin_enabled),false)
  $fn$;
  alter function seller_v3_review.internal_admin_open() owner to bito_connect_v3_closed_owner;
  revoke all on function seller_v3_review.internal_admin_open() from public,anon,authenticated,service_role;
  create or replace function seller_v3_review.pilot_open() returns boolean language sql stable set search_path='' as $fn$
   select coalesce((select runtime_enabled from seller_v3_review.pilot_control where singleton),false)
    or seller_v3_review.internal_admin_open()
  $fn$;
  create or replace function seller_v3_review.runtime_connection_check(p_ref text,p_kind text) returns boolean language sql stable security definer set search_path='' as $fn$
   select coalesce(p_ref='vyjocdlwfxrblusfngfq' and p_kind in ('seller','admin','scan','transfer')
    and session_user::text='bito_v3_'||p_kind||'_login'
    and current_setting('role',true)='bito_v3_'||p_kind||'_exec'
    and (exists(select 1 from seller_v3_review.pilot_control c where c.singleton
      and c.staging_ref=p_ref and c.external_issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1' and c.runtime_enabled)
      or (p_kind='admin' and seller_v3_review.internal_admin_open())),false)
  $fn$;
  -- Only restrictive original guards change. Original 25 permissive false
  -- policies and all 50 existing operational policies remain untouched.
  -- No seller/scan/transfer/Storage connection can pass these guards.
  for entry in select polrelid,polname,polcmd from pg_policy where polname like 'bito_v3_sealed_guard_%' and not polpermissive loop
   if entry.polcmd not in ('r','a','w') then raise exception 'Unexpected policy command';end if;
   execute format('alter policy %I on %s%s',entry.polname,entry.polrelid::regclass,
    case entry.polcmd when 'r' then ' using (seller_v3_review.internal_admin_open())'
     when 'a' then ' with check (seller_v3_review.internal_admin_open())'
     when 'w' then ' using (seller_v3_review.internal_admin_open()) with check (seller_v3_review.internal_admin_open())' end);
   n:=n+1;
  end loop;
  if n<>25 or (select count(*) from pg_policy where polname like 'bito_v3_sealed_allow_%' and polpermissive and (polqual is null or pg_get_expr(polqual,polrelid)='false') and (polwithcheck is null or pg_get_expr(polwithcheck,polrelid)='false'))<>25
   or exists(select 1 from pg_roles r where r.rolname in ('anon','authenticated','service_role','bito_v3_admin_exec','bito_v3_seller_exec','bito_v3_scan_exec','bito_v3_transfer_exec') and
     (has_table_privilege(r.oid,'seller_v3_review.pilot_control'::regclass,'SELECT,INSERT,UPDATE,DELETE') or has_function_privilege(r.oid,'seller_v3_review.internal_admin_open()'::regprocedure,'EXECUTE')))
   or seller_v3_review.internal_admin_open() or seller_v3_review.pilot_open() then raise exception 'Independent admin boundary failed';end if;
  -- Even a true internal setting cannot grant a non-admin connection access.
  -- This subtransaction has no account writes and always rolls back.
  begin
   update seller_v3_review.pilot_control set internal_admin_enabled=true where singleton;
   if seller_v3_review.internal_admin_open() or seller_v3_review.pilot_open()
    or exists(select 1 from unnest(array['admin','seller','scan','transfer']) k where seller_v3_review.runtime_connection_check('vyjocdlwfxrblusfngfq',k))
    then raise exception 'Unexpected authority from flag alone';end if;
   execute 'set local role bito_connect_v3_closed_owner';
   select exists(select id from public.objecten) into probe;
   if probe then raise exception 'Owner can read existing objects without admin connection';end if;
   execute 'reset role';
   raise exception using errcode='PZ022',message='Rollback internal flag probe';
  exception when sqlstate 'PZ022' then null;
  end;
  if not exists(select 1 from seller_v3_review.pilot_control where singleton and not internal_admin_enabled and not runtime_enabled)
   or seller_v3_review.pilot_open() then raise exception 'Internal flag probe did not roll back';end if;
  if mode='rollback' then raise exception using errcode='PZ021',message='Intentional independent admin rollback';end if;
  status:='SEALED_INSTALLED';
 exception when sqlstate 'PZ021' then status:='PASS_ROLLED_BACK';
 end;
 if mode='rollback' and (to_regprocedure('seller_v3_review.internal_admin_open()') is not null or exists(select 1 from pg_attribute where attrelid='seller_v3_review.pilot_control'::regclass and attname='internal_admin_enabled' and not attisdropped)) then raise exception 'Independent admin rollback incomplete';end if;
 perform set_config('bito.v3_internal_admin_result',jsonb_build_object('status',status,'restricted_guards',n,'internal_enabled',false,'external_enabled',false)::text,true);
end $install$;
select current_setting('bito.v3_internal_admin_result',true) result;
