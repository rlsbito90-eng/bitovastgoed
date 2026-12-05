-- Draft only; apply after bezichtigingsbegeleiding_v1 and isolated Storage API verification.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('bito-bezichtigingen','bito-bezichtigingen',false,10485760,array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf']);
-- Serialize metadata mutation against viewing completion. The lock lasts for the
-- Storage database transaction; an upload that finishes after closure is refused.
-- This does not claim atomicity for the underlying object-store byte lifecycle.
create function public.bezichtiging_bijlage_mutatie_toegestaan(p_bucket text,p_name text)
returns boolean language plpgsql volatile security invoker set search_path='' as $body$
declare v_status text;
begin
 if p_bucket <> 'bito-bezichtigingen' then return false; end if;
 if not coalesce(public.is_intern_gebruiker(auth.uid()),false) then return false; end if;
 if p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|heic|heif|pdf)
-- Restrictive policies fence this bucket even if other permissive storage policies exist.
create policy bezichtiging_storage_read on storage.objects for select to authenticated using (
 bucket_id='bito-bezichtigingen' and public.is_intern_gebruiker(auth.uid()) and exists (
 select 1 from public.bezichtigingen v where v.id::text=split_part(name,'/',1)
 ));
create policy bezichtiging_storage_read_fence on storage.objects as restrictive for select to authenticated using (
 bucket_id<>'bito-bezichtigingen' or (public.is_intern_gebruiker(auth.uid()) and exists(select 1 from public.bezichtigingen v where v.id::text=split_part(name,'/',1))));
create policy bezichtiging_storage_insert on storage.objects for insert to authenticated with check (
 bucket_id='bito-bezichtigingen' and public.bezichtiging_bijlage_mutatie_toegestaan(bucket_id,name));
create policy bezichtiging_storage_insert_fence on storage.objects as restrictive for insert to authenticated with check (
 bucket_id<>'bito-bezichtigingen' or (public.bezichtiging_bijlage_mutatie_toegestaan(bucket_id,name)));
create policy bezichtiging_storage_no_update on storage.objects as restrictive for update to authenticated using (bucket_id<>'bito-bezichtigingen') with check (bucket_id<>'bito-bezichtigingen');
create policy bezichtiging_storage_delete on storage.objects for delete to authenticated using (
 bucket_id='bito-bezichtigingen' and public.bezichtiging_bijlage_mutatie_toegestaan(bucket_id,name));
create policy bezichtiging_storage_delete_fence on storage.objects as restrictive for delete to authenticated using (
 bucket_id<>'bito-bezichtigingen' or (public.bezichtiging_bijlage_mutatie_toegestaan(bucket_id,name)));
create policy bezichtiging_storage_anon_fence on storage.objects as restrictive for all to anon using (bucket_id<>'bito-bezichtigingen') with check (bucket_id<>'bito-bezichtigingen');
commit;
 then return false; end if;
 select status into v_status from public.bezichtigingen
 where id=split_part(p_name,'/',1)::uuid for update;
 return coalesce(v_status in ('gepland','in_uitvoering'),false);
end $body$;
revoke all on function public.bezichtiging_bijlage_mutatie_toegestaan(text,text) from public,anon,authenticated;
grant execute on function public.bezichtiging_bijlage_mutatie_toegestaan(text,text) to authenticated;
-- Object name = viewing UUID / random UUID + safe extension. No arbitrary paths.
-- Restrictive policies fence this bucket even if other permissive storage policies exist.
create policy bezichtiging_storage_read on storage.objects for select to authenticated using (
 bucket_id='bito-bezichtigingen' and public.is_intern_gebruiker(auth.uid()) and exists (
 select 1 from public.bezichtigingen v where v.id::text=split_part(name,'/',1)
 ));
create policy bezichtiging_storage_read_fence on storage.objects as restrictive for select to authenticated using (
 bucket_id<>'bito-bezichtigingen' or (public.is_intern_gebruiker(auth.uid()) and exists(select 1 from public.bezichtigingen v where v.id::text=split_part(name,'/',1))));
create policy bezichtiging_storage_insert on storage.objects for insert to authenticated with check (
 bucket_id='bito-bezichtigingen' and public.bezichtiging_bijlage_mutatie_toegestaan(bucket_id,name));
create policy bezichtiging_storage_insert_fence on storage.objects as restrictive for insert to authenticated with check (
 bucket_id<>'bito-bezichtigingen' or (public.bezichtiging_bijlage_mutatie_toegestaan(bucket_id,name)));
create policy bezichtiging_storage_no_update on storage.objects as restrictive for update to authenticated using (bucket_id<>'bito-bezichtigingen') with check (bucket_id<>'bito-bezichtigingen');
create policy bezichtiging_storage_delete on storage.objects for delete to authenticated using (
 bucket_id='bito-bezichtigingen' and public.bezichtiging_bijlage_mutatie_toegestaan(bucket_id,name));
create policy bezichtiging_storage_delete_fence on storage.objects as restrictive for delete to authenticated using (
 bucket_id<>'bito-bezichtigingen' or (public.bezichtiging_bijlage_mutatie_toegestaan(bucket_id,name)));
create policy bezichtiging_storage_anon_fence on storage.objects as restrictive for all to anon using (bucket_id<>'bito-bezichtigingen') with check (bucket_id<>'bito-bezichtigingen');
commit;
