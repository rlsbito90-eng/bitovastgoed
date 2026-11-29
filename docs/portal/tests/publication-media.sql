\set ON_ERROR_STOP on
-- Disposable fixture: sanitized byte storage stands in for a separate private
-- object store. No actual CRM file or storage credential is used.
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
create table bito_portal_private.prepared_media(
 id uuid primary key default gen_random_uuid(),
 object_id uuid not null references public.objecten(id),
 bron text not null check(bron in ('foto','document')),
 bron_id uuid not null,
 media_type text not null check(media_type in ('foto','plattegrond','document')),
 mime text not null check(mime in ('image/jpeg','image/png','image/webp','application/pdf')),
 data bytea not null check(octet_length(data) between 1 and 20971520),
 digest bytea generated always as (sha256(data)) stored,
 active boolean not null default true,
 check((bron='foto' and media_type in ('foto','plattegrond')) or (bron='document' and media_type in ('document','plattegrond'))),
 check(media_type<>'foto' or mime<>'application/pdf'),
 check(bron<>'document' or mime='application/pdf')
);
create unique index prepared_media_current_source on bito_portal_private.prepared_media(object_id,bron,bron_id) where active;
create table bito_portal_private.media_drafts(
 publication_id uuid not null references bito_portal_private.publications(id),
 asset_id uuid not null references bito_portal_private.prepared_media(id),
 digest bytea not null,
 position integer not null check(position between 1 and 40),
 media_type text not null check(media_type in ('foto','plattegrond','document')),
 titel text not null check(length(trim(titel)) between 1 and 160),
 hoofdfoto boolean not null check(not hoofdfoto or media_type='foto'),
 primary key(publication_id,position), unique(publication_id,asset_id)
);
create unique index media_draft_cover on bito_portal_private.media_drafts(publication_id) where hoofdfoto;
create table bito_portal_private.media_releases(
 id uuid primary key default gen_random_uuid(),
 publication_id uuid not null, revision integer not null,
 asset_id uuid not null references bito_portal_private.prepared_media(id),
 digest bytea not null,
 position integer not null check(position between 1 and 40),
 media_type text not null check(media_type in ('foto','plattegrond','document')),
 titel text not null check(length(trim(titel)) between 1 and 160),
 hoofdfoto boolean not null check(not hoofdfoto or media_type='foto'),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision),
 unique(publication_id,revision,position),unique(publication_id,revision,asset_id)
);
alter table bito_portal_private.publication_events drop constraint publication_events_actie_check;
alter table bito_portal_private.publication_events add check(actie in ('aanmaken','opslaan','opslaan_media','opslaan_kenmerken','publiceren','pauzeren','archiveren'));
do $$
declare t text;
begin
 foreach t in array array['prepared_media','media_drafts','media_releases'] loop
  execute format('alter table bito_portal_private.%I enable row level security',t);
  execute format('revoke all on bito_portal_private.%I from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_publication_writer,portal_ci_registration,portal_ci_review',t);
 end loop;
end $$;
grant select on bito_portal_private.prepared_media to portal_ci_publication_executor,portal_ci_offer_executor;
grant select,insert,delete on bito_portal_private.media_drafts to portal_ci_publication_executor;
grant insert on bito_portal_private.media_releases to portal_ci_publication_executor;
grant select on bito_portal_private.media_releases to portal_ci_offer_executor;
create policy prepared_writer on bito_portal_private.prepared_media for select to portal_ci_publication_executor using(true);
create policy prepared_reader on bito_portal_private.prepared_media for select to portal_ci_offer_executor using(true);
create policy draft_writer on bito_portal_private.media_drafts for all to portal_ci_publication_executor using(true) with check(true);
create policy release_writer on bito_portal_private.media_releases for insert to portal_ci_publication_executor with check(true);
create policy release_reader on bito_portal_private.media_releases for select to portal_ci_offer_executor using(true);
-- A previously reviewed, sanitized artifact is pinned to its digest. This
-- trusted artifact catalogue must be populated from the real source by a
-- separately authorized ingestion workflow; no browser can write it.
create function bito_portal_private.runtime_save_media(p_actor uuid,p_id uuid,p_revision integer,p_items jsonb,p_reviewed boolean)
returns integer language plpgsql security definer set search_path='' as $$
declare p bito_portal_private.publications%rowtype; item jsonb; a bito_portal_private.prepared_media%rowtype; n integer:=0;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_reviewed is distinct from true or p_items is null or jsonb_typeof(p_items)<>'array' or octet_length(p_items::text)>24000 then raise exception 'invalid_media_selection';end if;
 if jsonb_array_length(p_items)>40 then raise exception 'invalid_media_selection';end if;
 select * into p from bito_portal_private.publications where id=p_id for update;
 if not found or p.revision is distinct from p_revision then raise exception 'publication_revision_conflict';end if;
 if p.status not in ('concept','gepauzeerd') then raise exception 'not_editable';end if;
 delete from bito_portal_private.media_drafts where publication_id=p.id;
 for item in select value from jsonb_array_elements(p_items) loop
  if jsonb_typeof(item)<>'object' or (select count(*) from jsonb_object_keys(item))<>5 or not (item ?& array['bron','bronId','type','titel','hoofdfoto'])
   or jsonb_typeof(item->'hoofdfoto')<>'boolean' or jsonb_typeof(item->'titel')<>'string' then raise exception 'invalid_media_item';end if;
  select * into a from bito_portal_private.prepared_media where object_id=p.object_id and active and bron=item->>'bron' and bron_id=(item->>'bronId')::uuid;
  if not found or (a.media_type is distinct from item->>'type' and not(a.bron='document' and item->>'type'='plattegrond')) then raise exception 'media_source_denied';end if;
  n:=n+1;
  insert into bito_portal_private.media_drafts values(p.id,a.id,a.digest,n,item->>'type',trim(item->>'titel'),(item->>'hoofdfoto')::boolean);
 end loop;
 -- Only after every selected artifact passed current provenance/digest validation.
 update bito_portal_private.publication_drafts set media_voorselectie=null where publication_id=p.id;
 update bito_portal_private.publications set revision=p.revision+1 where id=p.id;
 insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,p.revision+1,'opslaan_media',p_actor);
 return p.revision+1;
end $$;
-- Same transaction as publishing. If any selected file was replaced or
-- withdrawn, the publication transaction (including audit) fails entirely.
create function bito_portal_private.copy_media_on_release()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='gepubliceerd' and new.released_revision is distinct from old.released_revision then
  if exists(select 1 from bito_portal_private.media_drafts d left join bito_portal_private.prepared_media a on a.id=d.asset_id and a.object_id=new.object_id and a.active and a.digest=d.digest where d.publication_id=new.id and a.id is null) then raise exception 'media_review_outdated';end if;
  insert into bito_portal_private.media_releases(publication_id,revision,asset_id,digest,position,media_type,titel,hoofdfoto)
   select new.id,new.released_revision,d.asset_id,d.digest,d.position,d.media_type,d.titel,d.hoofdfoto from bito_portal_private.media_drafts d where d.publication_id=new.id;
 end if;
 return new;
end $$;
create trigger publication_media_release after update on bito_portal_private.publications for each row execute function bito_portal_private.copy_media_on_release();
-- Reuse the existing current publication authorization. No source IDs,
-- digest, object ID, storage paths or private data in public metadata.
create function bito_portal_private.runtime_media_manifest(p_issuer text,p_subject text,p_publication uuid,p_revision integer)
returns table(id uuid,type text,titel text,mime text,bytes integer,hoofdfoto boolean)
language sql stable security definer set search_path='' as $$
 select m.id,m.media_type,m.titel,a.mime,octet_length(a.data),m.hoofdfoto
 from bito_portal_private.runtime_offers(p_issuer,p_subject,null,p_publication,1) p
 join bito_portal_private.media_releases m on m.publication_id=p.id and m.revision=p.revision
 join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest
 where p.revision=p_revision order by m.position
$$;
create function bito_portal_private.runtime_media_bytes(p_issuer text,p_subject text,p_publication uuid,p_revision integer,p_media uuid)
returns table(mime text,data bytea) language sql stable security definer set search_path='' as $$
 select a.mime,a.data
 from bito_portal_private.runtime_media_manifest(p_issuer,p_subject,p_publication,p_revision) visible
 join bito_portal_private.media_releases m on m.id=visible.id
 join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest
 where visible.id=p_media
$$;
grant create on schema bito_portal_private to portal_ci_publication_executor,portal_ci_offer_executor;
alter function bito_portal_private.runtime_save_media(uuid,uuid,integer,jsonb,boolean) owner to portal_ci_publication_executor;
alter function bito_portal_private.copy_media_on_release() owner to portal_ci_publication_executor;
alter function bito_portal_private.runtime_media_manifest(text,text,uuid,integer) owner to portal_ci_offer_executor;
alter function bito_portal_private.runtime_media_bytes(text,text,uuid,integer,uuid) owner to portal_ci_offer_executor;
revoke create on schema bito_portal_private from portal_ci_publication_executor,portal_ci_offer_executor;
revoke all on function bito_portal_private.runtime_save_media(uuid,uuid,integer,jsonb,boolean),bito_portal_private.copy_media_on_release(),bito_portal_private.runtime_media_manifest(text,text,uuid,integer),bito_portal_private.runtime_media_bytes(text,text,uuid,integer,uuid) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_offer_reader,portal_ci_publication_writer;
grant execute on function bito_portal_private.runtime_save_media(uuid,uuid,integer,jsonb,boolean) to portal_ci_publication_writer;
grant execute on function bito_portal_private.runtime_media_manifest(text,text,uuid,integer),bito_portal_private.runtime_media_bytes(text,text,uuid,integer,uuid) to portal_ci_offer_reader;
commit;
