\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Synthetic source of truth only. An actual seller permission record must be
-- reconciled before production; this API does not create seller consent.
alter table bito_portal_private.publication_events drop constraint publication_events_actie_check;
alter table bito_portal_private.publication_events add check(actie in ('aanmaken','opslaan','opslaan_media','opslaan_kenmerken','toestemming_koppelen','publiceren','pauzeren','archiveren'));
-- Synthetic source ownership metadata; not the live CRM schema.
alter table public.object_fotos add column portal_ci_object_id uuid references public.objecten(id),add column portal_ci_plattegrond boolean not null default false;
alter table public.object_documenten add column portal_ci_object_id uuid references public.objecten(id),add column portal_ci_plattegrond boolean not null default false,add column portal_ci_vertrouwelijk boolean not null default true;
grant select(id,portal_ci_object_id,portal_ci_plattegrond) on public.object_fotos to portal_ci_publication_executor;
grant select(id,portal_ci_object_id,portal_ci_plattegrond,portal_ci_vertrouwelijk) on public.object_documenten to portal_ci_publication_executor;
create policy internal_api_photo_metadata on public.object_fotos for select to portal_ci_publication_executor using(true);
create policy internal_api_document_metadata on public.object_documenten for select to portal_ci_publication_executor using(true);
grant select(id,label) on public.relaties to portal_ci_publication_executor;
grant select(id,relatie_id,portal_ci_actief) on public.relatie_contactpersonen to portal_ci_publication_executor;
grant select(id,status,relatie_id,contactpersoon_id) on bito_portal_private.accounts to portal_ci_publication_executor;
create policy internal_api_relations on public.relaties for select to portal_ci_publication_executor using(true);
create policy internal_api_contacts on public.relatie_contactpersonen for select to portal_ci_publication_executor using(true);
create policy internal_api_accounts on bito_portal_private.accounts for select to portal_ci_publication_executor using(true);
-- Draft validation shared with the internal command; empty text is allowed until release.
create function bito_portal_private.valid_agreement_draft(v jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare n jsonb; f jsonb; a jsonb;
begin
 if v is null or jsonb_typeof(v)<>'object' then return false;end if;
 if (select count(*) from jsonb_object_keys(v))<>2 or not(v ?& array['nda','koperfee']) then return false;end if;
 n:=v->'nda';f:=v->'koperfee';a:=f->'voor';
 if jsonb_typeof(n) is distinct from 'object' or jsonb_typeof(f) is distinct from 'object' or jsonb_typeof(a) is distinct from 'array' then return false;end if;
 return coalesce((select count(*) from jsonb_object_keys(n))=2 and n ?& array['vereist','tekst'] and
  (select count(*) from jsonb_object_keys(f))=3 and f ?& array['vereist','tekst','voor'] and
  jsonb_typeof(n->'vereist')='boolean' and jsonb_typeof(f->'vereist')='boolean' and
  jsonb_typeof(n->'tekst')='string' and jsonb_typeof(f->'tekst')='string' and
  length(n->>'tekst')<=12000 and length(f->>'tekst')<=12000 and jsonb_array_length(a) between 1 and 3 and a ? 'bod' and
  not exists(select 1 from jsonb_array_elements(a) x where jsonb_typeof(x)<>'string' or x#>>'{}' not in ('introductie','bezichtiging','bod')) and
  jsonb_array_length(a)=(select count(distinct x) from jsonb_array_elements(a) x),false);
end $$;
revoke all on function bito_portal_private.valid_agreement_draft(jsonb) from public,anon,authenticated,service_role;
grant execute on function bito_portal_private.valid_agreement_draft(jsonb) to portal_ci_publication_executor;
create function bito_portal_private.runtime_internal_publication(p_actor uuid,p_object uuid,p_command jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p bito_portal_private.publications%rowtype; d bito_portal_private.publication_drafts%rowtype;
 act text:=p_command->>'actie'; rev integer; changes jsonb; consent uuid; core jsonb; facts jsonb; media jsonb; c jsonb; rels uuid[]; accts uuid[]; pending jsonb; item jsonb; source_id uuid; source_type text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>65536 or act is null or (p_command->>'objectId')::uuid is distinct from p_object then raise exception 'invalid_command';end if;
 if not exists(select 1 from public.objecten where id=p_object) then raise exception 'object_scope_denied';end if;
 select * into p from bito_portal_private.publications where object_id=p_object for update;
 if act in ('aanmaken','aanmaken_standaard') then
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
      if not exists(select 1 from public.object_fotos f where f.id=source_id and f.portal_ci_object_id=p_object and source_type=case when f.portal_ci_plattegrond then 'plattegrond' else 'foto' end) then raise exception 'media_source_denied';end if;
     elsif item->>'bron'='document' then
      if source_type is distinct from 'plattegrond' or not exists(select 1 from public.object_documenten f where f.id=source_id and f.portal_ci_object_id=p_object and f.portal_ci_plattegrond and not f.portal_ci_vertrouwelijk) then raise exception 'media_source_denied';end if;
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
   select portal_ci_toestemming into consent from public.objecten where id=p_object and portal_ci_beschikbaar;
   if consent is null then raise exception 'current_seller_consent_required';end if;
   update bito_portal_private.publication_drafts set toestemming_versie=consent where publication_id=p.id;
   update bito_portal_private.publications set revision=rev+1 where id=p.id;
   insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,rev+1,act,p_actor);
  elsif act in ('publiceren','pauzeren','archiveren') then perform bito_portal_private.runtime_publication_command(p_actor,act,p.id,null,rev);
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
  'relatieOpties',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'label',r.label) order by r.label,r.id) from (select distinct r.id,coalesce(nullif(r.label,''),'Relatie') label from public.relaties r join bito_portal_private.accounts a on a.relatie_id=r.id and a.status='goedgekeurd' join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief order by 2,1 limit 500) r),'[]'::jsonb),
  'accountOpties',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'label',a.label) order by a.label,a.id) from (select a.id,coalesce(nullif(r.label,''),'Account')||' · '||left(a.id::text,8) label from bito_portal_private.accounts a join public.relaties r on r.id=a.relatie_id join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief where a.status='goedgekeurd' order by 2,1 limit 500) a),'[]'::jsonb))
  ||case when p.id is null then '{}'::jsonb else jsonb_build_object('kenmerken',facts,'mediaSelectie',media,'mediaVoorselectie',d.media_voorselectie,'voorwaarden',d.voorwaarden,'brochureStatus',(select j.status from bito_portal_private.brochure_jobs j where j.publication_id=p.id and j.revision=p.released_revision and p.status='gepubliceerd')) end;
end $$;
grant create on schema bito_portal_private to portal_ci_publication_executor;
alter function bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb) owner to portal_ci_publication_executor;
revoke create on schema bito_portal_private from portal_ci_publication_executor;
revoke all on function bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_registration,portal_ci_review,portal_ci_brochure_generator,portal_ci_publication_writer;
-- New dedicated login can only call scoped workspace API, not raw commands.
create role portal_ci_internal_publication nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_internal_publication;
grant execute on function bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb) to portal_ci_internal_publication;
commit;
