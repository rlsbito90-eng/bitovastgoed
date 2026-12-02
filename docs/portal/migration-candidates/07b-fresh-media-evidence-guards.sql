-- REVIEW CANDIDATE 07b — additional fresh-schema invoker guards.
-- Same reviewed logic, no worker rights or elevated function execution.
-- Requires actual-shaped CRM name/contact and media metadata columns.
-- Local structural smoke test only, not a production migration.
create function bito_portal_private.contact_is_blocked(p_relation uuid,p_contact uuid)
returns boolean language sql stable set search_path='' as $blocked$
 select coalesce((select blocked from bito_portal_private.contact_access_events where relation_id=p_relation and contact_id=p_contact order by revision desc limit 1),false)
$blocked$;
revoke all on function bito_portal_private.contact_is_blocked(uuid,uuid) from public,anon,authenticated,service_role;

create function bito_portal_private.snapshot_terms_party()
returns trigger language plpgsql set search_path='' as $snapshot$
begin
 select r.bedrijfsnaam,c.naam into new.party_snapshot,new.contact_snapshot
 from public.relaties r join public.relatie_contactpersonen c on c.relatie_id=r.id and not bito_portal_private.contact_is_blocked(r.id,c.id)
 where r.id=new.relation_id and c.id=new.contact_id and r.soft_deleted_at is null;
 if new.party_snapshot is null or length(trim(new.party_snapshot)) not between 1 and 250 or new.contact_snapshot is null or length(trim(new.contact_snapshot)) not between 1 and 250 then raise exception 'terms_not_available';end if;
 return new;
end $snapshot$;
revoke all on function bito_portal_private.snapshot_terms_party() from public,anon,authenticated,service_role;

create function bito_portal_private.crm_media_source(p_object uuid,p_source text,p_id uuid)
returns table(path text,kind text,bytes bigint,source_version timestamptz)
language sql stable set search_path='' as $$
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
revoke all on function bito_portal_private.crm_media_source(uuid,text,uuid) from public,anon,authenticated,service_role;

create function bito_portal_private.prepared_media_source_current(p_asset uuid,p_object uuid,p_digest bytea)
returns boolean language sql stable set search_path='' as $current$
 select exists(select 1 from bito_portal_private.prepared_media a
 join bito_portal_private.prepared_media_source_bindings b on b.asset_id=a.id and b.prepared_digest=a.digest
 cross join lateral bito_portal_private.crm_media_source(a.object_id,a.bron,a.bron_id) s
 where a.id=p_asset and a.object_id=p_object and a.active and a.digest=p_digest
 and a.media_type=b.source_kind and b.source_kind=s.kind and b.source_path=s.path
 and b.source_bytes=s.bytes and b.source_version=s.source_version)
$current$;
revoke all on function bito_portal_private.prepared_media_source_current(uuid,uuid,bytea) from public,anon,authenticated,service_role;

create function bito_portal_private.copy_media_on_release()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.status='gepubliceerd' and new.released_revision is distinct from old.released_revision then
  if exists(select 1 from bito_portal_private.media_drafts d left join bito_portal_private.prepared_media a on a.id=d.asset_id and a.object_id=new.object_id and a.active and a.digest=d.digest and bito_portal_private.prepared_media_source_current(a.id,new.object_id,d.digest) where d.publication_id=new.id and a.id is null) then raise exception 'media_review_outdated';end if;
  insert into bito_portal_private.media_releases(publication_id,revision,asset_id,digest,position,media_type,titel,hoofdfoto)
   select new.id,new.released_revision,d.asset_id,d.digest,d.position,d.media_type,d.titel,d.hoofdfoto from bito_portal_private.media_drafts d where d.publication_id=new.id;
 end if;
 return new;
end $$;
revoke all on function bito_portal_private.copy_media_on_release() from public,anon,authenticated,service_role;

create function bito_portal_private.enqueue_brochure()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.status is distinct from old.status or new.released_revision is distinct from old.released_revision then
  update bito_portal_private.brochure_jobs set status='vervallen',lease_token=null,lease_until=null
  where publication_id=new.id and status in ('wachtrij','bezig','mislukt') and (new.status<>'gepubliceerd' or revision<>new.released_revision);
  if new.status='gepubliceerd' and new.released_revision is distinct from old.released_revision then
   insert into bito_portal_private.brochure_jobs(publication_id,revision) values(new.id,new.released_revision) on conflict do nothing;
  end if;
 end if;
 return new;
end $$;
revoke all on function bito_portal_private.enqueue_brochure() from public,anon,authenticated,service_role;
create trigger snapshot_terms_party before insert on bito_portal_private.terms_evidence for each row execute function bito_portal_private.snapshot_terms_party();
create trigger publication_media_release after update on bito_portal_private.publications for each row execute function bito_portal_private.copy_media_on_release();
create trigger publication_brochure_enqueue after update on bito_portal_private.publications for each row execute function bito_portal_private.enqueue_brochure();
