-- CONCEPT: only exercised against disposable schema-aligned fixtures.
-- Separate read-only source role. No grants to public clients.
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
create role portal_ci_source_reader nologin noinherit nobypassrls;
create role portal_ci_source_executor nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_source_executor;
grant usage on schema bito_portal_private to portal_ci_source_reader;
grant select(id,status,is_archived,soft_deleted_at,intern_vertrouwelijk) on public.objecten to portal_ci_source_executor;
grant select(id,soft_deleted_at) on public.relaties to portal_ci_source_executor;
grant select(id,relatie_id,email) on public.relatie_contactpersonen to portal_ci_source_executor;
grant select(id,object_id,storage_path,is_plattegrond,bestandsgrootte_bytes,updated_at) on public.object_fotos to portal_ci_source_executor;
grant select(id,object_id,storage_path,documenttype,vertrouwelijk,mime_type,bestandsgrootte_bytes,created_at,bestandsnaam) on public.object_documenten to portal_ci_source_executor;
create policy source_object on public.objecten for select to portal_ci_source_executor using(true);
create policy source_relation on public.relaties for select to portal_ci_source_executor using(true);
create policy source_contact on public.relatie_contactpersonen for select to portal_ci_source_executor using(true);
create policy source_photo on public.object_fotos for select to portal_ci_source_executor using(true);
create policy source_document on public.object_documenten for select to portal_ci_source_executor using(true);
create function bito_portal_private.crm_object_available(p_object uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.objecten o where o.id=p_object and o.status::text='beschikbaar' and not o.is_archived and o.soft_deleted_at is null)
$$;
create function bito_portal_private.crm_contact_current(p_relation uuid,p_contact uuid,p_verified_email text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.relaties r join public.relatie_contactpersonen c on c.relatie_id=r.id where r.id=p_relation and r.soft_deleted_at is null and c.id=p_contact and p_verified_email is not null and length(trim(p_verified_email))>0 and lower(trim(c.email))=lower(trim(p_verified_email)))
$$;
-- Trusted server ingestion only. Exact source ID and object association.
-- No arbitrary URL/path provided by caller. Reject wrong folder, nested paths,
-- traversal, oversize and unknown formats. Real bytes must still be sanitized.
create function bito_portal_private.crm_media_source(p_object uuid,p_source text,p_id uuid)
returns table(path text,kind text,bytes bigint,source_version timestamptz)
language sql stable security definer set search_path='' as $$
 select f.storage_path,case when f.is_plattegrond then 'plattegrond' else 'foto' end,f.bestandsgrootte_bytes,f.updated_at
 from public.object_fotos f where p_source='foto' and f.object_id=p_object and f.id=p_id
 and f.bestandsgrootte_bytes between 1 and 20971520
 and f.storage_path ~ ('^'||p_object::text||'/fotos/[a-zA-Z0-9_-][a-zA-Z0-9._-]*[.](jpg|jpeg|png|webp)$')
 and f.storage_path not like '%..%'
 union all
 select d.storage_path,case when d.documenttype::text='plattegrond' then 'plattegrond' else 'document' end,d.bestandsgrootte_bytes,d.created_at
 from public.object_documenten d where p_source='document' and d.object_id=p_object and d.id=p_id
 and d.vertrouwelijk is false and d.documenttype::text<>'informatiememorandum' and d.mime_type='application/pdf'
 and d.bestandsgrootte_bytes between 1 and 20971520
 and d.bestandsnaam !~* '(^|[^a-z0-9])im([^a-z0-9]|$)|informatie[[:space:]]*memorandum|investment[[:space:]]*memorandum'
 and d.storage_path ~ ('^'||p_object::text||'/documenten/[a-zA-Z0-9_-][a-zA-Z0-9._-]*[.][pP][dD][fF]$')
 and d.storage_path not like '%..%'
$$;
grant create on schema bito_portal_private to portal_ci_source_executor;
alter function bito_portal_private.crm_object_available(uuid) owner to portal_ci_source_executor;
alter function bito_portal_private.crm_contact_current(uuid,uuid,text) owner to portal_ci_source_executor;
alter function bito_portal_private.crm_media_source(uuid,text,uuid) owner to portal_ci_source_executor;
revoke create on schema bito_portal_private from portal_ci_source_executor;
revoke all on function bito_portal_private.crm_object_available(uuid),bito_portal_private.crm_contact_current(uuid,uuid,text),bito_portal_private.crm_media_source(uuid,text,uuid) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_internal_publication,portal_ci_brochure_generator,portal_ci_publication_writer;
grant execute on function bito_portal_private.crm_object_available(uuid),bito_portal_private.crm_contact_current(uuid,uuid,text),bito_portal_private.crm_media_source(uuid,text,uuid) to portal_ci_source_reader;
commit;
