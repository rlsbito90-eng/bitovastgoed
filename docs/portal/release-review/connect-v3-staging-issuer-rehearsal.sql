-- ROLLBACK ONLY. Target independently verified non-default Connect staging.
-- Does not enable runtime, create accounts, change auth.users/sessions or grant permissions.
do $issuer$
declare
 old_issuer constant text := 'https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1';
 new_issuer constant text := 'https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1';
 signatures constant text[] := array['seller_v3_review.intake_identity(text,uuid,text)','seller_v3_review.request_access(text,uuid,text)','seller_v3_review.approve(uuid,text,uuid,uuid,uuid,text,boolean,boolean)'];
 sig text; fn oid; original text; actual text;
 baseline text; after_rollback text; changed int:=0; denied int:=0;
begin
 if current_user<>'postgres' or session_user<>'postgres'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='omdxaxicsolspjzbsjfb' and external_issuer=old_issuer and not runtime_enabled)
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='pilot_control_external_issuer_check' and convalidated and pg_get_constraintdef(oid) like '%'||old_issuer||'%')
 or exists(select 1 from seller_v3_review.accounts) or exists(select 1 from seller_v3_review.applications)
 or exists(select 1 from seller_v3_review.intake_files)
 or exists(select 1 from pg_roles where rolname in ('bito_v3_seller_exec','bito_v3_admin_exec','bito_v3_scan_exec','bito_v3_transfer_exec'))
 or (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review' and p.prosrc like '%'||old_issuer||'%')<>3
 or seller_v3_review.pilot_open() then raise exception 'Sealed issuer prerequisite failed';end if;
 select md5(string_agg(x,'|' order by x)) into baseline from (
 select p.oid::text||':'||pg_get_functiondef(p.oid)||':'||p.proowner||':'||coalesce(p.proacl::text,'') x from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review'
 union all select conname||':'||pg_get_constraintdef(oid) from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass
 union all select to_jsonb(p)::text from seller_v3_review.pilot_control p
 ) t;
 begin
  alter table seller_v3_review.pilot_control drop constraint pilot_control_external_issuer_check;
  update seller_v3_review.pilot_control set external_issuer=new_issuer where singleton;
  alter table seller_v3_review.pilot_control add constraint pilot_control_external_issuer_check check(external_issuer='https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1');
  foreach sig in array signatures loop
   fn:=to_regprocedure(sig);
   if fn is null then raise exception 'Missing issuer function';end if;
   original:=pg_get_functiondef(fn);
   if original not like '%'||old_issuer||'%' then raise exception 'Unexpected issuer function';end if;
   execute replace(original,old_issuer,new_issuer);
   actual:=pg_get_functiondef(fn);
   if actual is distinct from replace(original,old_issuer,new_issuer) then raise exception 'Unexpected function change';end if;
   changed:=changed+1;
  end loop;
  if changed<>3 or seller_v3_review.pilot_open() or exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review' and p.prosrc like '%'||old_issuer||'%') then raise exception 'Issuer mismatch';end if;
  -- Both issuer values must be rejected while runtime is sealed.
  if seller_v3_review.intake_identity(old_issuer,'00000000-0000-4000-8000-000000000001','synthetic@example.invalid') is distinct from false
  or seller_v3_review.intake_identity(new_issuer,'00000000-0000-4000-8000-000000000001','synthetic@example.invalid') is distinct from false then raise exception 'Sealed identity gate failed';end if;
  foreach sig in array array[old_issuer,new_issuer] loop
   begin
    perform seller_v3_review.request_access(sig,'00000000-0000-4000-8000-000000000001','synthetic@example.invalid');
    raise exception 'Sealed access request unexpectedly succeeded';
   exception when insufficient_privilege then denied:=denied+1;
   end;
  end loop;
  begin
   update seller_v3_review.pilot_control set external_issuer=old_issuer where singleton;
   raise exception 'Old issuer unexpectedly accepted';
  exception when check_violation then denied:=denied+1;end;
  if denied<>3 or exists(select 1 from seller_v3_review.applications) then raise exception 'Incomplete denial proof';end if;
  raise exception using errcode='PZ005',message='Intentional issuer rehearsal rollback';
 exception when sqlstate 'PZ005' then null;
 end;
 select md5(string_agg(x,'|' order by x)) into after_rollback from (
 select p.oid::text||':'||pg_get_functiondef(p.oid)||':'||p.proowner||':'||coalesce(p.proacl::text,'') x from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='seller_v3_review'
 union all select conname||':'||pg_get_constraintdef(oid) from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass
 union all select to_jsonb(p)::text from seller_v3_review.pilot_control p
 ) t;
 if baseline is distinct from after_rollback or seller_v3_review.pilot_open() then raise exception 'Issuer rollback mismatch';end if;
 perform set_config('bito.v3_issuer_rehearsal',jsonb_build_object('status','PASS_ROLLED_BACK','functions',changed,'sealed_request_denials',2,'old_issuer_constraint_denial',1,'fingerprint_match',true)::text,true);
end $issuer$;
select current_setting('bito.v3_issuer_rehearsal',true) result;
