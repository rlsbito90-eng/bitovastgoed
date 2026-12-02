-- Review-only fresh brochure runtime. No roles, grants, or operational job scheduling.
create function bito_portal_private.runtime_brochure_input(p_id uuid,p_revision integer)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('propositie',q.payload,'datum',q.datum,'fingerprint',encode(sha256(convert_to(q.payload::text||'|'||q.datum||'|'||q.digests::text,'UTF8')),'hex'))
 from (
 select jsonb_build_object('id',p.id,'revision',v.revision,'titel',v.titel,'regio',v.regio,'vastgoedtype',v.vastgoedtype,'samenvatting',v.samenvatting,
 'vraagprijs',v.vraagprijs,'jaarhuur',v.jaarhuur,'oppervlakte',v.oppervlakte,'verhuursituatie',v.verhuursituatie,'strategie',v.strategie,
 'presentatie',v.kenmerken||jsonb_build_object('media',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'type',m.media_type,'titel',m.titel,'mime',a.mime,'bytes',octet_length(a.data),'hoofdfoto',m.hoofdfoto) order by m.position)
 from bito_portal_private.media_releases m join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest and bito_portal_private.prepared_media_source_current(a.id,p.object_id,m.digest) where m.publication_id=p.id and m.revision=v.revision),'[]'::jsonb))) payload,
 to_char(v.released_at at time zone 'Europe/Amsterdam','YYYY-MM-DD') datum,
 coalesce((select jsonb_agg(encode(m.digest,'hex') order by m.position) from bito_portal_private.media_releases m where m.publication_id=p.id and m.revision=v.revision),'[]'::jsonb) digests
 from bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 
 where p.id=p_id and p.status='gepubliceerd' and v.revision=p_revision
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and exists(select 1 from bito_portal_private.settings where singleton and enabled)
 and not exists(select 1 from bito_portal_private.media_releases m left join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest and bito_portal_private.prepared_media_source_current(a.id,p.object_id,m.digest) where m.publication_id=p.id and m.revision=v.revision and a.id is null)
 ) q
$$;
create function bito_portal_private.runtime_brochure_image(p_id uuid,p_revision integer,p_media uuid,p_fingerprint text)
returns table(data bytea) language sql stable set search_path='' as $$
 select a.data from bito_portal_private.media_releases m join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest
 where m.id=p_media and m.publication_id=p_id and m.revision=p_revision and m.media_type in ('foto','plattegrond') and a.mime in ('image/png','image/jpeg')
 and bito_portal_private.runtime_brochure_input(p_id,p_revision)->>'fingerprint'=p_fingerprint
$$;
create function bito_portal_private.runtime_store_brochure(p_id uuid,p_revision integer,p_lease uuid,p_fingerprint text,p_bytes bytea)
returns boolean language plpgsql set search_path='' as $$
declare n integer; j bito_portal_private.brochure_jobs%rowtype;
begin
 select * into j from bito_portal_private.brochure_jobs where publication_id=p_id and revision=p_revision for update;
 if not found or j.status<>'bezig' or p_lease is null or j.lease_token is distinct from p_lease or j.lease_until<=clock_timestamp() then return false;end if;
 if p_fingerprint is null or p_fingerprint!~'^[0-9a-f]{64}$' or p_bytes is null or octet_length(p_bytes) not between 5 and 20971520 or substring(p_bytes from 1 for 5)<>convert_to('%PDF-','UTF8') then return false;end if;
 -- One statement rechecks the current release at insertion. Even if another
 -- transaction withdraws consent/media subsequently, download rechecks it.
 insert into bito_portal_private.released_brochures(publication_id,revision,data)
 select p_id,p_revision,p_bytes where bito_portal_private.runtime_brochure_input(p_id,p_revision)->>'fingerprint'=p_fingerprint
 on conflict do nothing;
 get diagnostics n=row_count;return n=1;
end $$;
create function bito_portal_private.runtime_claim_brochure_job()
returns table(id uuid,revision integer,lease uuid) language plpgsql set search_path='' as $$
begin
 update bito_portal_private.brochure_jobs j set status='mislukt',lease_token=null,lease_until=null
 where j.status='bezig' and j.lease_until<=now() and j.attempts>=3;
 return query
 with candidate as (
  select j.publication_id,j.revision from bito_portal_private.brochure_jobs j
  where j.attempts<3 and ((j.status='wachtrij' and j.next_attempt<=now()) or (j.status='bezig' and j.lease_until<=now()))
  and bito_portal_private.runtime_brochure_input(j.publication_id,j.revision) is not null
  order by j.next_attempt,j.publication_id,j.revision limit 1 for update of j skip locked
 )
 update bito_portal_private.brochure_jobs j set status='bezig',attempts=j.attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes'
 from candidate c where j.publication_id=c.publication_id and j.revision=c.revision
 returning j.publication_id,j.revision,j.lease_token;
end $$;
create function bito_portal_private.runtime_finish_brochure_job(p_id uuid,p_revision integer,p_lease uuid)
returns text language plpgsql set search_path='' as $$
declare j bito_portal_private.brochure_jobs%rowtype; outcome text;
begin
 select * into j from bito_portal_private.brochure_jobs where publication_id=p_id and revision=p_revision for update;
 if not found or j.status<>'bezig' or j.lease_token is distinct from p_lease or j.lease_until<=now() then return 'verouderd';end if;
 if bito_portal_private.runtime_brochure_input(p_id,p_revision) is null then outcome:='vervallen';
 elsif exists(select 1 from bito_portal_private.released_brochures b where b.publication_id=p_id and b.revision=p_revision and b.active) then outcome:='gereed';
 elsif j.attempts>=3 then outcome:='mislukt';
 else outcome:='wachtrij';end if;
 update bito_portal_private.brochure_jobs set status=outcome,lease_token=null,lease_until=null,next_attempt=now()+make_interval(secs=>30*j.attempts) where publication_id=p_id and revision=p_revision;
 return outcome;
end $$;
revoke all on function bito_portal_private.runtime_brochure_input(uuid,integer),bito_portal_private.runtime_brochure_image(uuid,integer,uuid,text),bito_portal_private.runtime_store_brochure(uuid,integer,uuid,text,bytea),bito_portal_private.runtime_claim_brochure_job(),bito_portal_private.runtime_finish_brochure_job(uuid,integer,uuid) from public,anon,authenticated,service_role;
