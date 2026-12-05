\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
create role portal_ci_brochure_generator nologin noinherit nobypassrls;
create role portal_ci_brochure_executor nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_brochure_generator,portal_ci_brochure_executor;
grant usage on schema public to portal_ci_brochure_executor;
grant select on bito_portal_private.settings,bito_portal_private.publications,bito_portal_private.publication_versions,bito_portal_private.media_releases,bito_portal_private.prepared_media to portal_ci_brochure_executor;
grant select(id,portal_ci_beschikbaar,portal_ci_toestemming) on public.objecten to portal_ci_brochure_executor;
grant insert on bito_portal_private.released_brochures to portal_ci_brochure_executor;
create policy generator_settings on bito_portal_private.settings for select to portal_ci_brochure_executor using(true);
create policy generator_publications on bito_portal_private.publications for select to portal_ci_brochure_executor using(true);
create policy generator_versions on bito_portal_private.publication_versions for select to portal_ci_brochure_executor using(true);
create policy generator_media on bito_portal_private.media_releases for select to portal_ci_brochure_executor using(true);
create policy generator_prepared on bito_portal_private.prepared_media for select to portal_ci_brochure_executor using(true);
create policy generator_object on public.objecten for select to portal_ci_brochure_executor using(true);
create policy generator_insert on bito_portal_private.released_brochures for insert to portal_ci_brochure_executor with check(true);
-- All fields explicitly selected; immutable release and digest set form token.
create function bito_portal_private.runtime_brochure_input(p_id uuid,p_revision integer)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('propositie',q.payload,'datum',q.datum,'fingerprint',encode(sha256(convert_to(q.payload::text||'|'||q.datum||'|'||q.digests::text,'UTF8')),'hex'))
 from (
 select jsonb_build_object('id',p.id,'revision',v.revision,'titel',v.titel,'regio',v.regio,'vastgoedtype',v.vastgoedtype,'samenvatting',v.samenvatting,
 'vraagprijs',v.vraagprijs,'jaarhuur',v.jaarhuur,'oppervlakte',v.oppervlakte,'verhuursituatie',v.verhuursituatie,'strategie',v.strategie,
 'presentatie',v.kenmerken||jsonb_build_object('media',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'type',m.media_type,'titel',m.titel,'mime',a.mime,'bytes',octet_length(a.data),'hoofdfoto',m.hoofdfoto) order by m.position)
 from bito_portal_private.media_releases m join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest where m.publication_id=p.id and m.revision=v.revision),'[]'::jsonb))) payload,
 to_char(v.released_at at time zone 'Europe/Amsterdam','YYYY-MM-DD') datum,
 coalesce((select jsonb_agg(encode(m.digest,'hex') order by m.position) from bito_portal_private.media_releases m where m.publication_id=p.id and m.revision=v.revision),'[]'::jsonb) digests
 from bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join public.objecten o on o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=v.toestemming_versie
 where p.id=p_id and p.status='gepubliceerd' and v.revision=p_revision
 and exists(select 1 from bito_portal_private.settings where singleton and enabled)
 and not exists(select 1 from bito_portal_private.media_releases m left join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest where m.publication_id=p.id and m.revision=v.revision and a.id is null)
 ) q
$$;
create function bito_portal_private.runtime_brochure_image(p_id uuid,p_revision integer,p_media uuid,p_fingerprint text)
returns table(data bytea) language sql stable security definer set search_path='' as $$
 select a.data from bito_portal_private.media_releases m join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest
 where m.id=p_media and m.publication_id=p_id and m.revision=p_revision and m.media_type in ('foto','plattegrond') and a.mime in ('image/png','image/jpeg')
 and bito_portal_private.runtime_brochure_input(p_id,p_revision)->>'fingerprint'=p_fingerprint
$$;
create function bito_portal_private.runtime_store_brochure(p_id uuid,p_revision integer,p_fingerprint text,p_bytes bytea)
returns boolean language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if p_fingerprint is null or p_fingerprint!~'^[0-9a-f]{64}$' or p_bytes is null or octet_length(p_bytes) not between 5 and 20971520 or substring(p_bytes from 1 for 5)<>convert_to('%PDF-','UTF8') then return false;end if;
 -- One statement rechecks the current release at insertion. Even if another
 -- transaction withdraws consent/media subsequently, download rechecks it.
 insert into bito_portal_private.released_brochures(publication_id,revision,data)
 select p_id,p_revision,p_bytes where bito_portal_private.runtime_brochure_input(p_id,p_revision)->>'fingerprint'=p_fingerprint
 on conflict do nothing;
 get diagnostics n=row_count;return n=1;
end $$;
grant create on schema bito_portal_private to portal_ci_brochure_executor;
alter function bito_portal_private.runtime_brochure_input(uuid,integer) owner to portal_ci_brochure_executor;
alter function bito_portal_private.runtime_brochure_image(uuid,integer,uuid,text) owner to portal_ci_brochure_executor;
alter function bito_portal_private.runtime_store_brochure(uuid,integer,text,bytea) owner to portal_ci_brochure_executor;
revoke create on schema bito_portal_private from portal_ci_brochure_executor;
revoke all on function bito_portal_private.runtime_brochure_input(uuid,integer),bito_portal_private.runtime_brochure_image(uuid,integer,uuid,text),bito_portal_private.runtime_store_brochure(uuid,integer,text,bytea) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_offer_reader,portal_ci_publication_writer;
grant execute on function bito_portal_private.runtime_brochure_input(uuid,integer),bito_portal_private.runtime_brochure_image(uuid,integer,uuid,text),bito_portal_private.runtime_store_brochure(uuid,integer,text,bytea) to portal_ci_brochure_generator;
commit;
