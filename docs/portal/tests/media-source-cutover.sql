\set ON_ERROR_STOP on
-- Rehearsal only. No real files, storage keys or hosted buckets. The binding
-- is written by the fixture owner to model a trusted, reviewed ingestion.
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
create table bito_portal_private.prepared_media_source_bindings(
 asset_id uuid primary key references bito_portal_private.prepared_media(id),
 source_path text not null, source_kind text not null check(source_kind in ('foto','plattegrond','document')),
 source_bytes bigint not null check(source_bytes between 1 and 20971520),source_version timestamptz not null,
 prepared_digest bytea not null check(octet_length(prepared_digest)=32)
);
alter table bito_portal_private.prepared_media_source_bindings enable row level security;
revoke all on bito_portal_private.prepared_media_source_bindings from public,anon,authenticated,service_role,portal_ci_v1_offer_reader,portal_ci_internal_publication,portal_ci_brochure_generator;
grant select on bito_portal_private.prepared_media_source_bindings,bito_portal_private.prepared_media to portal_ci_source_executor;
create policy media_source_binding_read on bito_portal_private.prepared_media_source_bindings for select to portal_ci_source_executor using(true);
create policy media_source_prepared_read on bito_portal_private.prepared_media for select to portal_ci_source_executor using(true);
create function bito_portal_private.crm_media_selection_allowed(p_object uuid,p_source text,p_id uuid,p_kind text)
returns boolean language sql stable security definer set search_path='' as $selection$
 select exists(select 1 from bito_portal_private.crm_media_source(p_object,p_source,p_id) s where s.kind=p_kind)
$selection$;
create function bito_portal_private.prepared_media_source_current(p_asset uuid,p_object uuid,p_digest bytea)
returns boolean language sql stable security definer set search_path='' as $current$
 select exists(select 1 from bito_portal_private.prepared_media a
 join bito_portal_private.prepared_media_source_bindings b on b.asset_id=a.id and b.prepared_digest=a.digest
 cross join lateral bito_portal_private.crm_media_source(a.object_id,a.bron,a.bron_id) s
 where a.id=p_asset and a.object_id=p_object and a.active and a.digest=p_digest
 and a.media_type=b.source_kind and b.source_kind=s.kind and b.source_path=s.path
 and b.source_bytes=s.bytes and b.source_version=s.source_version)
$current$;
grant create on schema bito_portal_private to portal_ci_source_executor;
alter function bito_portal_private.crm_media_selection_allowed(uuid,text,uuid,text) owner to portal_ci_source_executor;
alter function bito_portal_private.prepared_media_source_current(uuid,uuid,bytea) owner to portal_ci_source_executor;
revoke create on schema bito_portal_private from portal_ci_source_executor;
revoke all on function bito_portal_private.crm_media_selection_allowed(uuid,text,uuid,text),bito_portal_private.prepared_media_source_current(uuid,uuid,bytea) from public,anon,authenticated,service_role,portal_ci_v1_offer_reader,portal_ci_internal_publication,portal_ci_brochure_generator;
grant execute on function bito_portal_private.crm_media_selection_allowed(uuid,text,uuid,text) to portal_ci_publication_executor;
grant execute on function bito_portal_private.prepared_media_source_current(uuid,uuid,bytea) to portal_ci_publication_executor,portal_ci_offer_executor,portal_ci_brochure_executor;
create or replace function bito_portal_private.runtime_save_media(p_actor uuid,p_id uuid,p_revision integer,p_items jsonb,p_reviewed boolean)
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
  if not found or a.media_type is distinct from item->>'type' or not bito_portal_private.prepared_media_source_current(a.id,a.object_id,a.digest) then raise exception 'media_source_denied';end if;
  n:=n+1;
  insert into bito_portal_private.media_drafts values(p.id,a.id,a.digest,n,item->>'type',trim(item->>'titel'),(item->>'hoofdfoto')::boolean);
 end loop;
 -- Only after every selected artifact passed current provenance/digest validation.
 update bito_portal_private.publication_drafts set media_voorselectie=null where publication_id=p.id;
 update bito_portal_private.publications set revision=p.revision+1 where id=p.id;
 insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,p.revision+1,'opslaan_media',p_actor);
 return p.revision+1;
end $$;

create or replace function bito_portal_private.copy_media_on_release()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='gepubliceerd' and new.released_revision is distinct from old.released_revision then
  if exists(select 1 from bito_portal_private.media_drafts d left join bito_portal_private.prepared_media a on a.id=d.asset_id and a.object_id=new.object_id and a.active and a.digest=d.digest and bito_portal_private.prepared_media_source_current(a.id,new.object_id,d.digest) where d.publication_id=new.id and a.id is null) then raise exception 'media_review_outdated';end if;
  insert into bito_portal_private.media_releases(publication_id,revision,asset_id,digest,position,media_type,titel,hoofdfoto)
   select new.id,new.released_revision,d.asset_id,d.digest,d.position,d.media_type,d.titel,d.hoofdfoto from bito_portal_private.media_drafts d where d.publication_id=new.id;
 end if;
 return new;
end $$;

create or replace function bito_portal_private.runtime_media_manifest(p_issuer text,p_subject text,p_publication uuid,p_revision integer)
returns table(id uuid,type text,titel text,mime text,bytes integer,hoofdfoto boolean)
language sql stable security definer set search_path='' as $$
 select m.id,m.media_type,m.titel,a.mime,octet_length(a.data),m.hoofdfoto
 from bito_portal_private.runtime_offers(p_issuer,p_subject,null,p_publication,1) p
 join bito_portal_private.media_releases m on m.publication_id=p.id and m.revision=p.revision
 join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest and bito_portal_private.prepared_media_source_current(a.id,a.object_id,m.digest)
 where p.revision=p_revision order by m.position
$$;

create or replace function bito_portal_private.runtime_brochure(p_issuer text,p_subject text,p_publication uuid,p_revision integer)
returns table(data bytea) language sql stable security definer set search_path='' as $$
 select b.data
 from bito_portal_private.runtime_offers(p_issuer,p_subject,null,p_publication,1) p
 join bito_portal_private.released_brochures b on b.publication_id=p.id and b.revision=p.revision and b.active
 where p.revision=p_revision
 and not exists(select 1 from bito_portal_private.media_releases m
  left join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest and bito_portal_private.prepared_media_source_current(a.id,a.object_id,m.digest)
  where m.publication_id=p.id and m.revision=p.revision and a.id is null)
$$;

create or replace function bito_portal_private.runtime_brochure_input(p_id uuid,p_revision integer)
returns jsonb language sql stable security definer set search_path='' as $$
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

create or replace function bito_portal_private.runtime_internal_publication(p_actor uuid,p_object uuid,p_command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p bito_portal_private.publications%rowtype; d bito_portal_private.publication_drafts%rowtype;
 act text:=p_command->>'actie'; rev integer; changes jsonb; consent uuid; core jsonb; facts jsonb; media jsonb; c jsonb; rels uuid[]; accts uuid[]; pending jsonb; item jsonb; source_id uuid; source_type text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>65536 or act is null or (p_command->>'objectId')::uuid is distinct from p_object then raise exception 'invalid_command';end if;
 if not exists(select 1 from public.objecten where id=p_object) then raise exception 'object_scope_denied';end if;
 select * into p from bito_portal_private.publications where object_id=p_object for update;
 if act in ('mandaat_registreren','mandaat_opzeggen') then
  perform bito_portal_private.runtime_mandate_command(p_actor,p_object,p_command);
 elsif act in ('aanmaken','aanmaken_standaard') then
  if p.id is not null then raise exception 'publication_revision_conflict';end if;
  if act='aanmaken' then perform bito_portal_private.runtime_publication_command(p_actor,'aanmaken',null,p_object,0);
  else
   perform bito_portal_private.runtime_create_standard(p_actor,p_object,p_command->'inhoud',p_command->'kenmerken');
   pending:=p_command->'mediaVoorselectie';
   if pending is not null then
    if jsonb_typeof(pending)<>'array' or octet_length(pending::text)>24000 then raise exception 'invalid_media_selection';end if;
    if jsonb_array_length(pending)>40 then raise exception 'invalid_media_selection';end if;
    for item in select value from jsonb_array_elements(pending) loop
     if jsonb_typeof(item)<>'object' or (select count(*) from jsonb_object_keys(item))<>5 or not(item ?& array['bron','bronId','type','titel','hoofdfoto']) or jsonb_typeof(item->'hoofdfoto')<>'boolean' or jsonb_typeof(item->'titel')<>'string' or length(trim(item->>'titel')) not between 1 and 160 then raise exception 'invalid_media_item';end if;
     source_id:=(item->>'bronId')::uuid;source_type:=item->>'type';
     if item->>'bron'='foto' then
      if not bito_portal_private.crm_media_selection_allowed(p_object,'foto',source_id,source_type) then raise exception 'media_source_denied';end if;
     elsif item->>'bron'='document' then
      if source_type is distinct from 'plattegrond' or not bito_portal_private.crm_media_selection_allowed(p_object,'document',source_id,source_type) then raise exception 'media_source_denied';end if;
     else raise exception 'invalid_media_item';end if;
     if (item->>'hoofdfoto')::boolean and source_type is distinct from 'foto' then raise exception 'invalid_media_item';end if;
    end loop;
    if (select count(*) from jsonb_array_elements(pending) x)<>(select count(distinct (x->>'bron',x->>'bronId')) from jsonb_array_elements(pending) x) or (select count(*) from jsonb_array_elements(pending) x where (x->>'hoofdfoto')::boolean)>1 then raise exception 'invalid_media_selection';end if;
    if jsonb_array_length(pending)>0 then
     update bito_portal_private.publication_drafts set media_voorselectie=pending where publication_id=(select id from bito_portal_private.publications where object_id=p_object);
    end if;
   end if;
  end if;
 elsif act<>'lezen' then
  if p.id is null or p.id is distinct from (p_command->>'id')::uuid then raise exception 'object_scope_denied';end if;
  rev:=(p_command->>'expectedRevision')::integer;
  if rev is distinct from p.revision then raise exception 'publication_revision_conflict';end if;
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  changes:=p_command->'wijzigingen';
  if act in ('opslaan','opslaan_geheel') then
   if changes->>'niveau'='openbaar' or changes->'teaser' is distinct from 'null'::jsonb then raise exception 'public_teaser_not_implemented';end if;
   rels:=array(select x::uuid from jsonb_array_elements_text(changes->'relatieMachtigingen') x);
   accts:=array(select x::uuid from jsonb_array_elements_text(changes->'accountMachtigingen') x);
   if act='opslaan_geheel' then
    perform bito_portal_private.runtime_save_publication_bundle(p_actor,p.id,rev,changes->>'niveau',changes->'inhoud',p_command->'kenmerken',rels,accts,p_command->'media'->'selectie',coalesce((p_command->'media'->>'beoordeeld')::boolean,false));
    if p_command ? 'voorwaarden' then
     if not bito_portal_private.valid_agreement_draft(p_command->'voorwaarden') then raise exception 'invalid_agreement_draft';end if;
     update bito_portal_private.publication_drafts set voorwaarden=p_command->'voorwaarden' where publication_id=p.id;
    end if;
   else perform bito_portal_private.runtime_publication_command(p_actor,'opslaan',p.id,null,rev,changes->>'niveau',changes->'inhoud',d.toestemming_versie,rels,accts);end if;
  elsif act='opslaan_kenmerken' then perform bito_portal_private.runtime_publication_command(p_actor,act,p.id,null,rev,null,p_command->'kenmerken');
  elsif act='opslaan_media' then perform bito_portal_private.runtime_save_media(p_actor,p.id,rev,p_command->'selectie',(p_command->>'beoordeeld')::boolean);
  elsif act='toestemming_koppelen' then
   if p.status not in ('concept','gepauzeerd') then raise exception 'not_editable';end if;
   perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
   consent:=bito_portal_private.current_publication_permission(p_object);
   if consent is null then raise exception 'current_seller_consent_required';end if;
   update bito_portal_private.publication_drafts set toestemming_versie=consent where publication_id=p.id;
   update bito_portal_private.publications set revision=rev+1 where id=p.id;
   insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,rev+1,act,p_actor);
  elsif act in ('publiceren','pauzeren','archiveren') then
   if act='publiceren' then perform bito_portal_private.assert_reviewed_config_revision(p.id,(p_command->>'expectedConfigRevision')::integer);end if;
   perform bito_portal_private.runtime_publication_command(p_actor,act,p.id,null,rev);
  else raise exception 'invalid_command';end if;
 end if;
 select * into p from bito_portal_private.publications where object_id=p_object;
 c:=null;facts:=null;media:=null;
 if p.id is not null then
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  core:='{"titel":"","regio":"","vastgoedtype":"","samenvatting":"","vraagprijs":null,"jaarhuur":null,"oppervlakte":null,"verhuursituatie":null,"strategie":null}'::jsonb||d.inhoud;
  facts:='{"oppervlakteType":null,"huurgrondslag":null,"prijsconditie":null,"peildatum":null,"adres":null,"bouwjaar":null,"energielabel":null,"aantalEenheden":null,"rendementsbasisBevestigd":false,"bestemming":null,"vergunningstatus":null,"transactievoorwaarden":null}'::jsonb||d.kenmerken;
  select coalesce(jsonb_agg(jsonb_build_object('bron',a.bron,'bronId',a.bron_id,'type',m.media_type,'titel',m.titel,'hoofdfoto',m.hoofdfoto) order by m.position),'[]'::jsonb) into media
   from bito_portal_private.media_drafts m join bito_portal_private.prepared_media a on a.id=m.asset_id where m.publication_id=p.id;
  c:=jsonb_build_object('id',p.id,'objectId',p.object_id,'revision',p.revision,'status',p.status,'niveau',d.niveau,'inhoud',core,'teaser',null,'relatieMachtigingen',d.relaties,'accountMachtigingen',d.accounts,'verkoperToestemmingVersie',d.toestemming_versie);
 end if;
 -- Only approved linked accounts are selectable. These labels remain internal.
 return jsonb_build_object('ok',true,'objectId',p_object,'concept',c,
  'mandaat',bito_portal_private.exclusive_mandate_status(p_object),
  'mandaatPartijen',bito_portal_private.exclusive_mandate_parties(p_object),
  'relatieOpties',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'label',r.label) order by r.label,r.id) from (select distinct r.id,coalesce(nullif(r.label,''),'Relatie') label from public.relaties r join bito_portal_private.accounts a on a.relatie_id=r.id and a.status='goedgekeurd' join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief order by 2,1 limit 500) r),'[]'::jsonb),
  'accountOpties',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'label',a.label) order by a.label,a.id) from (select a.id,coalesce(nullif(r.label,''),'Account')||' · '||left(a.id::text,8) label from bito_portal_private.accounts a join public.relaties r on r.id=a.relatie_id join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief where a.status='goedgekeurd' order by 2,1 limit 500) a),'[]'::jsonb))
  ||case when p.id is null then '{}'::jsonb else jsonb_build_object('kenmerken',facts,'mediaSelectie',media,'mediaVoorselectie',d.media_voorselectie,'voorwaarden',d.voorwaarden,'brochureStatus',(select j.status from bito_portal_private.brochure_jobs j where j.publication_id=p.id and j.revision=p.released_revision and p.status='gepubliceerd')) end;
end $$;
commit;
