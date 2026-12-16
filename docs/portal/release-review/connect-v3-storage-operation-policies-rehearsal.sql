-- ROLLBACK ONLY. Candidate operation-scoped Storage RLS in isolated staging.
-- Keep the existing blanket restrictive seal intact throughout. No object metadata
-- mutations, gateway calls, worker enrollment or real file uploads. SQL proof only.
-- Operation names: https://github.com/supabase/storage/blob/master/src/http/routes/operations.ts
do $proof$
declare
 before_hash text; after_hash text; op text; expected_read boolean; expected_upload boolean;
 checks int:=0; role_checks int:=0;
 p constant text:='de000000-0000-4000-8000-000000008204/documenten/connect_de000000-0000-4000-8000-000000008203.pdf';
begin
 if current_user<>'postgres' or session_user<>'postgres'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='omdxaxicsolspjzbsjfb' and not runtime_enabled and external_issuer='https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1')
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%' and rolcanlogin)
 or exists(select 1 from seller_v3_review.storage_worker_identity)
 or exists(select 1 from seller_v3_review.storage_worker_jobs)
 or exists(select 1 from seller_v3_review.file_transfers)
 or exists(select 1 from storage.objects)
 or (select count(*) from pg_policy where polrelid='storage.objects'::regclass)<>1
 or not exists(select 1 from pg_policy where polrelid='storage.objects'::regclass and polname='bito_v3_sealed_objects' and not polpermissive and polcmd='*')
 or not exists(select 1 from storage.buckets where id='bito-objecten' and public=false)
 or has_schema_privilege('authenticated','seller_v3_review','USAGE')
 or exists(select 1 from pg_proc pr join pg_namespace n on n.oid=pr.pronamespace where n.nspname='seller_v3_review' and has_function_privilege('authenticated',pr.oid,'EXECUTE'))
 or seller_v3_review.pilot_open() then raise exception 'Sealed policy prerequisites failed';end if;
 select md5(string_agg(x,'|' order by x)) into before_hash from (
 select pr.oid::text||':'||coalesce(pr.proacl::text,'')||':'||pg_get_functiondef(pr.oid) x from pg_proc pr join pg_namespace n on n.oid=pr.pronamespace where n.nspname in ('seller_v3_review','storage')
 union all select nspname||':'||coalesce(nspacl::text,'') from pg_namespace where nspname in ('seller_v3_review','storage')
 union all select c.oid::text||':'||coalesce(c.relacl::text,'')||':'||c.relrowsecurity::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('seller_v3_review','storage')
 union all select polname||':'||polcmd::text||':'||polpermissive::text||':'||polroles::text||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),'') from pg_policy where polrelid in ('storage.objects'::regclass,'storage.buckets'::regclass)
 ) q;
 begin
  -- TEMPORARY grants only, covered by rollback. Do not remove the seal.
  grant usage on schema seller_v3_review to authenticated;
  grant execute on function seller_v3_review.storage_worker_allowed(text,text) to authenticated;
  create policy bito_v3_candidate_upload on storage.objects for insert to authenticated
   with check(bucket_id='bito-objecten' and storage.allow_only_operation('object.upload') and seller_v3_review.storage_worker_allowed(bucket_id,name));
  create policy bito_v3_candidate_read on storage.objects for select to authenticated
   using(bucket_id='bito-objecten' and storage.allow_only_operation('object.get_authenticated') and seller_v3_review.storage_worker_allowed(bucket_id,name));
  create policy bito_v3_candidate_no_update on storage.objects as restrictive for update to public
   using(bucket_id is distinct from 'bito-objecten') with check(bucket_id is distinct from 'bito-objecten');
  create policy bito_v3_candidate_no_delete on storage.objects as restrictive for delete to public
   using(bucket_id is distinct from 'bito-objecten');
  if (select count(*) from pg_policy where polrelid='storage.objects'::regclass)<>5
   or (select count(*) from pg_policy where polrelid='storage.objects'::regclass and polpermissive)<>2
   or not exists(select 1 from pg_policy where polrelid='storage.objects'::regclass and polname='bito_v3_sealed_objects' and not polpermissive and polcmd='*')
   then raise exception 'Unexpected policy catalog';end if;
  for op in select unnest(array['storage.object.upload','object.upload','storage.object.get_authenticated','object.get_authenticated','storage.object.list','storage.object.list_v2','storage.object.sign','storage.object.sign_many','storage.object.sign_upload_url','storage.object.upload_signed','storage.object.get_signed','storage.object.get_public','storage.object.copy','storage.object.move','storage.object.upload_update','storage.object.delete','storage.object.delete_many','storage.s3.upload','storage.tus.upload.create','object','']) loop
   perform set_config('storage.operation',op,true);
   expected_upload:=op in ('storage.object.upload','object.upload');
   expected_read:=op in ('storage.object.get_authenticated','object.get_authenticated');
   if storage.allow_only_operation('object.upload') is distinct from expected_upload or storage.allow_only_operation('object.get_authenticated') is distinct from expected_read then raise exception 'Operation mismatch: %',op;end if;
   -- No valid job and immutable runtime seal: even allowed operation names cannot grant access.
   if seller_v3_review.storage_worker_allowed('bito-objecten',p) is distinct from false then raise exception 'Sealed gate accepted operation';end if;
   checks:=checks+1;
  end loop;
  if (select count(*) from pg_proc pr join pg_namespace n on n.oid=pr.pronamespace where n.nspname='seller_v3_review' and has_function_privilege('authenticated',pr.oid,'EXECUTE'))<>1
  or exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='seller_v3_review' and c.relkind in ('r','p','v','m','f') and (has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') or has_any_column_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
  then raise exception 'Unexpected authenticated privileges';end if;
  select count(*) into role_checks from pg_roles r where r.rolname in ('anon','authenticated','service_role','bito_v3_seller_exec','bito_v3_admin_exec','bito_v3_scan_exec','bito_v3_transfer_exec','bito_v3_seller_login','bito_v3_admin_login','bito_v3_scan_login','bito_v3_transfer_login') and has_function_privilege(r.oid,'seller_v3_review.storage_worker_allowed(text,text)'::regprocedure,'EXECUTE') is not distinct from (r.rolname='authenticated');
  if role_checks<>11 or checks<>21 then raise exception 'Incomplete role or operation proof';end if;
  execute 'set local role authenticated';
  if seller_v3_review.storage_worker_allowed('bito-objecten',p) is distinct from false then raise exception 'Authenticated role passed sealed gate';end if;
  if exists(select 1 from storage.objects where bucket_id='bito-objecten') then raise exception 'Unexpected storage metadata access';end if;
  execute 'reset role';
  raise exception using errcode='PZ015',message='Intentional policy rollback';
 exception when sqlstate 'PZ015' then null;
 end;
 select md5(string_agg(x,'|' order by x)) into after_hash from (
 select pr.oid::text||':'||coalesce(pr.proacl::text,'')||':'||pg_get_functiondef(pr.oid) x from pg_proc pr join pg_namespace n on n.oid=pr.pronamespace where n.nspname in ('seller_v3_review','storage')
 union all select nspname||':'||coalesce(nspacl::text,'') from pg_namespace where nspname in ('seller_v3_review','storage')
 union all select c.oid::text||':'||coalesce(c.relacl::text,'')||':'||c.relrowsecurity::text from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('seller_v3_review','storage')
 union all select polname||':'||polcmd::text||':'||polpermissive::text||':'||polroles::text||':'||coalesce(pg_get_expr(polqual,polrelid),'')||':'||coalesce(pg_get_expr(polwithcheck,polrelid),'') from pg_policy where polrelid in ('storage.objects'::regclass,'storage.buckets'::regclass)
 ) q;
 if before_hash is distinct from after_hash or has_schema_privilege('authenticated','seller_v3_review','USAGE') or has_function_privilege('authenticated','seller_v3_review.storage_worker_allowed(text,text)'::regprocedure,'EXECUTE') or seller_v3_review.pilot_open() or exists(select 1 from storage.objects) then raise exception 'Rollback mismatch';end if;
 perform set_config('bito.v3_storage_policy_result',jsonb_build_object('status','PASS_ROLLED_BACK','operation_checks',checks,'reviewed_roles',role_checks,'fingerprint_match',true,'actual_gateway_tested',false,'positive_transfer_tested',false)::text,true);
end $proof$;
select current_setting('bito.v3_storage_policy_result',true) result;
