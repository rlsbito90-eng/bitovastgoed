-- SEALED STAGING ONLY. Create the empty private test bucket.
-- Supabase documents SQL bucket creation; never manipulate storage.objects metadata directly.
-- No service credentials, storage grants, signed URLs, uploads or runtime activation.
do $storage$
begin
 if current_user<>'postgres' or session_user<>'postgres'
 or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='omdxaxicsolspjzbsjfb' and not runtime_enabled and external_issuer='https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1')
 or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
 or exists(select 1 from pg_roles where rolname like 'bito_v3_%' and rolcanlogin)
 or exists(select 1 from bito_v3_session_review.participants)
 or exists(select 1 from storage.buckets)
 or exists(select 1 from storage.objects)
 or (select count(*) from pg_class where oid in ('storage.buckets'::regclass,'storage.objects'::regclass) and relrowsecurity)<>2
 or exists(select 1 from pg_policy where polrelid in ('storage.buckets'::regclass,'storage.objects'::regclass))
 or seller_v3_review.pilot_open() then raise exception 'Sealed empty storage prerequisite failed';end if;
 -- Use a stricter 3 MiB limit in this synthetic staging bucket, matching V3 worker cap.
 insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('bito-objecten','bito-objecten',false,3145728,array['application/pdf','image/jpeg','image/png']);
 -- No permissive policy exists. Restrictive guards also block this bucket if
 -- another permissive policy is introduced later; other buckets are unaffected.
 create policy bito_v3_sealed_objects on storage.objects as restrictive for all to public
 using(bucket_id is distinct from 'bito-objecten') with check(bucket_id is distinct from 'bito-objecten');
 create policy bito_v3_sealed_bucket on storage.buckets as restrictive for all to public
 using(id is distinct from 'bito-objecten') with check(id is distinct from 'bito-objecten');
 if not exists(select 1 from storage.buckets where id='bito-objecten' and name='bito-objecten' and public=false and file_size_limit=3145728 and allowed_mime_types=array['application/pdf','image/jpeg','image/png'])
 or (select count(*) from storage.buckets)<>1 or exists(select 1 from storage.objects)
 or (select count(*) from pg_policy where polrelid in ('storage.buckets'::regclass,'storage.objects'::regclass) and not polpermissive and polcmd='*' and polroles=array[0::oid])<>2
 or exists(select 1 from pg_policy where polrelid in ('storage.buckets'::regclass,'storage.objects'::regclass) and polpermissive)
 or seller_v3_review.pilot_open() then raise exception 'Sealed bucket validation failed';end if;
end $storage$;
