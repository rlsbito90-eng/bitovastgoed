-- Draft only; apply after bezichtigingsbegeleiding_v1 and isolated Storage API verification.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('bito-bezichtigingen','bito-bezichtigingen',false,10485760,array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf']);
-- Object name = viewing UUID / random UUID + safe extension. No arbitrary paths.
-- Restrictive policies fence this bucket even if other permissive storage policies exist.
create policy bezichtiging_storage_read on storage.objects for select to authenticated using (
 bucket_id='bito-bezichtigingen' and public.is_intern_gebruiker(auth.uid()) and exists (
 select 1 from public.bezichtigingen v where v.id::text=split_part(name,'/',1)
 ));
create policy bezichtiging_storage_read_fence on storage.objects as restrictive for select to authenticated using (
 bucket_id<>'bito-bezichtigingen' or (public.is_intern_gebruiker(auth.uid()) and exists(select 1 from public.bezichtigingen v where v.id::text=split_part(name,'/',1))));
create policy bezichtiging_storage_insert on storage.objects for insert to authenticated with check (
 bucket_id='bito-bezichtigingen' and public.is_intern_gebruiker(auth.uid())
 and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|png|webp|heic|heif|pdf)$'
 and exists(select 1 from public.bezichtigingen v where v.id::text=split_part(name,'/',1) and v.status in ('gepland','in_uitvoering')));
create policy bezichtiging_storage_insert_fence on storage.objects as restrictive for insert to authenticated with check (
 bucket_id<>'bito-bezichtigingen' or (public.is_intern_gebruiker(auth.uid())
 and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|png|webp|heic|heif|pdf)$'
 and exists(select 1 from public.bezichtigingen v where v.id::text=split_part(name,'/',1) and v.status in ('gepland','in_uitvoering'))));
create policy bezichtiging_storage_no_update on storage.objects as restrictive for update to authenticated using (bucket_id<>'bito-bezichtigingen') with check (bucket_id<>'bito-bezichtigingen');
create policy bezichtiging_storage_delete on storage.objects for delete to authenticated using (
 bucket_id='bito-bezichtigingen' and public.is_intern_gebruiker(auth.uid()) and exists(select 1 from public.bezichtigingen v where v.id::text=split_part(name,'/',1) and v.status in ('gepland','in_uitvoering')));
create policy bezichtiging_storage_delete_fence on storage.objects as restrictive for delete to authenticated using (
 bucket_id<>'bito-bezichtigingen' or (public.is_intern_gebruiker(auth.uid()) and exists(select 1 from public.bezichtigingen v where v.id::text=split_part(name,'/',1) and v.status in ('gepland','in_uitvoering'))));
create policy bezichtiging_storage_anon_fence on storage.objects as restrictive for all to anon using (bucket_id<>'bito-bezichtigingen') with check (bucket_id<>'bito-bezichtigingen');
commit;
