\set ON_ERROR_STOP on
-- Rehearsal only. Existing historical releases are NOT silently relinked.
-- The old fixture consent UUID is deliberately invalid for the new contract.
begin;
do $guard$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $guard$;
create function bito_portal_private.current_publication_permission(p_object uuid)
returns uuid language sql stable security definer set search_path='' as $permission$
 select s.id from bito_portal_private.exclusive_mandates m
 join bito_portal_private.seller_permissions s on s.id=m.permission_id and s.object_id=m.object_id and s.party_id=m.party_id
 join public.relaties r on r.id=m.party_id and r.soft_deleted_at is null
 join public.objecten o on o.id=m.object_id and m.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)
 where m.object_id=p_object and m.revoked_at is null and m.agreed_at<=now()
 and ((m.first_release_at is null and (m.publish_by is null or m.publish_by>now())) or (m.first_release_at<=now() and m.ends_at>now()))
 and s.channel in ('email','whatsapp','overeenkomst') and s.confirmed_at<=now() and s.revoked_at is null and (s.expires_at is null or s.expires_at>now())
 and bito_portal_private.crm_object_available(p_object)
$permission$;
grant create on schema bito_portal_private to portal_ci_mandate_executor;
alter function bito_portal_private.current_publication_permission(uuid) owner to portal_ci_mandate_executor;
revoke create on schema bito_portal_private from portal_ci_mandate_executor;
revoke all on function bito_portal_private.current_publication_permission(uuid) from public,anon,authenticated,service_role,portal_ci_v1_offer_reader,portal_ci_internal_publication,portal_ci_publication_writer;
grant execute on function bito_portal_private.current_publication_permission(uuid) to portal_ci_publication_executor;
grant select(publication_id,revision,toestemming_versie) on bito_portal_private.publication_versions to portal_ci_mandate_executor;
create policy mandate_version_binding_read on bito_portal_private.publication_versions for select to portal_ci_mandate_executor using(true);

create or replace function bito_portal_private.runtime_publication_command(
 p_actor uuid,p_action text,p_id uuid,p_object uuid,p_revision integer,
 p_level text default null,p_content jsonb default null,p_consent uuid default null,
 p_relations uuid[] default '{}',p_accounts uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare p bito_portal_private.publications%rowtype;
 d bito_portal_private.publication_drafts%rowtype;
 next_revision integer;
 next_status text;
 release_revision integer;
 k text;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then
  raise exception 'internal_actor_required' using errcode='42501';
 end if;
 if p_action='aanmaken' then
  if p_id is not null or p_object is null or p_revision is distinct from 0 then raise exception 'invalid_create';end if;
  insert into bito_portal_private.publications(object_id) values(p_object) returning * into p;
  insert into bito_portal_private.publication_drafts(publication_id) values(p.id);
  insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,0,p_action,p_actor);
  return jsonb_build_object('id',p.id,'revision',0,'status','concept');
 end if;
 if p_object is not null then raise exception 'object_cannot_change';end if;
 select * into p from bito_portal_private.publications where id=p_id for update;
 if not found or p.revision is distinct from p_revision then raise exception 'publication_revision_conflict';end if;
 next_revision:=p.revision+1;
 next_status:=p.status;
 release_revision:=p.released_revision;
 if p_action='opslaan' then
  if p.status not in ('concept','gepauzeerd') then raise exception 'not_editable';end if;
  if p_level is null or p_level not in ('openbaar','besloten','geselecteerd','vertrouwelijk')
    or p_content is null or jsonb_typeof(p_content)<>'object' or octet_length(p_content::text)>20000
    or p_relations is null or p_accounts is null or cardinality(p_relations)>500 or cardinality(p_accounts)>500
    or array_position(p_relations,null) is not null or array_position(p_accounts,null) is not null
    or (p_level<>'geselecteerd' and cardinality(p_relations)>0)
    or (p_level<>'vertrouwelijk' and cardinality(p_accounts)>0) then raise exception 'invalid_draft';end if;
  for k in select jsonb_object_keys(p_content) loop
   if k not in ('titel','regio','vastgoedtype','samenvatting','vraagprijs','jaarhuur','oppervlakte','verhuursituatie','strategie') then raise exception 'unexpected_publication_field';end if;
   if k in ('vraagprijs','jaarhuur','oppervlakte') then
    if jsonb_typeof(p_content->k) not in ('number','null') then raise exception 'invalid_amount';end if;
    if jsonb_typeof(p_content->k)='number' and (p_content->>k)::numeric<0 then raise exception 'invalid_amount';end if;
   elsif jsonb_typeof(p_content->k) not in ('string','null') then raise exception 'invalid_text';end if;
  end loop;
  update bito_portal_private.publication_drafts set niveau=p_level,inhoud=p_content,kenmerken=kenmerken||jsonb_build_object('rendementsbasisBevestigd',false),toestemming_versie=p_consent,relaties=p_relations,accounts=p_accounts where publication_id=p.id;
 elsif p_action='opslaan_kenmerken' then
  if p.status not in ('concept','gepauzeerd') then raise exception 'not_editable';end if;
  if p_content is null or jsonb_typeof(p_content)<>'object' or octet_length(p_content::text)>15000 then raise exception 'invalid_facts';end if;
  for k in select jsonb_object_keys(p_content) loop
   if k not in ('oppervlakteType','huurgrondslag','prijsconditie','peildatum','adres','bouwjaar','energielabel','aantalEenheden','rendementsbasisBevestigd','bestemming','vergunningstatus','transactievoorwaarden') then raise exception 'unexpected_fact';end if;
   if k='rendementsbasisBevestigd' then
    if jsonb_typeof(p_content->k)<>'boolean' then raise exception 'invalid_fact';end if;
   elsif k in ('bouwjaar','aantalEenheden') then
    if jsonb_typeof(p_content->k) not in ('number','null') then raise exception 'invalid_fact';end if;
    if jsonb_typeof(p_content->k)='number' and ((p_content->>k)::numeric<>trunc((p_content->>k)::numeric) or (k='bouwjaar' and (p_content->>k)::numeric not between 1000 and 2100) or (k='aantalEenheden' and (p_content->>k)::numeric not between 1 and 100000)) then raise exception 'invalid_fact';end if;
   elsif jsonb_typeof(p_content->k) not in ('string','null') or (length(p_content->>k)>(case k when 'transactievoorwaarden' then 2000 when 'energielabel' then 10 when 'peildatum' then 10 else 200 end) or (jsonb_typeof(p_content->k)='string' and length(trim(p_content->>k))=0)) then raise exception 'invalid_fact';
   end if;
  end loop;
  if (p_content->>'oppervlakteType') not in ('BVO','VVO','GO','perceel') or (p_content->>'huurgrondslag') not in ('contractueel','feitelijk ontvangen','indicatief') or (p_content->>'prijsconditie') not in ('k.k.','v.o.n.') then raise exception 'invalid_fact';end if;
  if p_content->>'peildatum' is not null then
   if (p_content->>'peildatum') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid_fact';end if;
   if to_char((p_content->>'peildatum')::date,'YYYY-MM-DD') is distinct from (p_content->>'peildatum') then raise exception 'invalid_fact';end if;
  end if;
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  if p_content->'rendementsbasisBevestigd'='true'::jsonb and ((p_content->>'huurgrondslag') is distinct from 'contractueel' or (p_content->>'prijsconditie') is distinct from 'k.k.' or p_content->>'peildatum' is null or coalesce((d.inhoud->>'vraagprijs')::numeric,0)<=0 or coalesce((d.inhoud->>'jaarhuur')::numeric,0)<=0) then raise exception 'invalid_yield_basis';end if;
  update bito_portal_private.publication_drafts set kenmerken=p_content where publication_id=p.id;
 elsif p_action='publiceren' then
  if p.status not in ('concept','gepauzeerd') then raise exception 'not_publishable';end if;
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  if d.media_voorselectie is not null then raise exception 'media_review_required';end if;
  -- Public teaser requires a separate approved release; until implemented
  -- fail closed rather than implicitly making an open publication.
  if d.niveau='openbaar' then raise exception 'public_teaser_not_implemented';end if;
  perform pg_advisory_xact_lock(hashtextextended(p.object_id::text,739127));
  if d.toestemming_versie is null or d.toestemming_versie is distinct from bito_portal_private.current_publication_permission(p.object_id) then raise exception 'current_seller_consent_required';end if;
  if (d.niveau='geselecteerd' and cardinality(d.relaties)=0) or (d.niveau='vertrouwelijk' and cardinality(d.accounts)=0) then raise exception 'recipient_required';end if;
  insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,vraagprijs,jaarhuur,oppervlakte,verhuursituatie,strategie,kenmerken,released_by)
   values(p.id,next_revision,d.niveau,d.toestemming_versie,trim(d.inhoud->>'titel'),trim(d.inhoud->>'regio'),trim(d.inhoud->>'vastgoedtype'),trim(d.inhoud->>'samenvatting'),
   (d.inhoud->>'vraagprijs')::numeric,(d.inhoud->>'jaarhuur')::numeric,(d.inhoud->>'oppervlakte')::numeric,d.inhoud->>'verhuursituatie',d.inhoud->>'strategie',d.kenmerken,p_actor);
  insert into bito_portal_private.publication_relation_grants(publication_id,revision,relatie_id)
   select p.id,next_revision,x from (select distinct unnest(d.relaties) as x) s;
  insert into bito_portal_private.publication_account_grants(publication_id,revision,account_id)
   select p.id,next_revision,x from (select distinct unnest(d.accounts) as x) s;
  next_status:='gepubliceerd'; release_revision:=next_revision;
 elsif p_action='pauzeren' then
  if p.status<>'gepubliceerd' then raise exception 'not_pausable';end if;
  next_status:='gepauzeerd';
 elsif p_action='archiveren' then
  if p.status<>'gepauzeerd' then raise exception 'not_archivable';end if;
  next_status:='gearchiveerd';
 else raise exception 'invalid_command';
 end if;
 update bito_portal_private.publications set revision=next_revision,status=next_status,released_revision=release_revision where id=p.id;
 insert into bito_portal_private.publication_events(publication_id,revision,actie,actor_id) values(p.id,next_revision,p_action,p_actor);
 return jsonb_build_object('id',p.id,'revision',next_revision,'status',next_status);
end $$;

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

create or replace function bito_portal_private.pin_exclusive_mandate()
returns trigger language plpgsql security definer set search_path='' as $$
declare obj uuid; m bito_portal_private.exclusive_mandates%rowtype; images boolean; docs boolean;
begin
 select object_id into strict obj from bito_portal_private.publications where id=new.publication_id;
 perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));
 select * into m from bito_portal_private.exclusive_mandates where object_id=obj and revoked_at is null for update;
 if not found or (m.first_release_at is null and m.publish_by<=now()) or m.ends_at<=now() then raise exception 'exclusive_mandate_required';end if;
 if new.toestemming_versie is distinct from m.permission_id or new.toestemming_versie is distinct from bito_portal_private.current_publication_permission(obj) then raise exception 'current_seller_consent_required';end if;
 select coalesce(bool_or(media_type='foto'),false),coalesce(bool_or(media_type<>'foto'),false) into images,docs from bito_portal_private.media_drafts where publication_id=new.publication_id;
 if not exists(select 1 from public.objecten o where o.id=obj and m.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)) or not bito_portal_private.seller_permission_allows(obj,m.permission_id,new.niveau,case when new.kenmerken->>'adres' is not null then 'adres' else 'regio' end,images,docs) then raise exception 'current_seller_consent_required';end if;
 if m.first_release_at is null then
  update bito_portal_private.exclusive_mandates set first_release_at=now(),ends_at=((now() at time zone 'Europe/Amsterdam')+make_interval(days=>m.duration_days)) at time zone 'Europe/Amsterdam' where id=m.id;
 end if;
 insert into bito_portal_private.exclusive_release_pins(publication_id,revision,mandate_id) values(new.publication_id,new.revision,m.id);
 return new;
end $$;

create or replace function bito_portal_private.exclusive_release_active(p_id uuid,p_revision integer)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from bito_portal_private.exclusive_release_pins x join bito_portal_private.exclusive_mandates m on m.id=x.mandate_id join bito_portal_private.publications p on p.id=x.publication_id and p.object_id=m.object_id join bito_portal_private.publication_versions v on v.publication_id=x.publication_id and v.revision=x.revision and v.toestemming_versie=m.permission_id join bito_portal_private.seller_permissions s on s.id=m.permission_id and s.object_id=m.object_id and s.party_id=m.party_id join public.relaties r on r.id=m.party_id and r.soft_deleted_at is null where x.publication_id=p_id and x.revision=p_revision and m.revoked_at is null and m.first_release_at<=now() and m.ends_at>now() and s.channel in ('email','whatsapp','overeenkomst') and s.revoked_at is null and (s.expires_at is null or s.expires_at>now()) and bito_portal_private.crm_object_available(m.object_id) and exists(select 1 from public.objecten o where o.id=m.object_id and m.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)))
$$;

create or replace function bito_portal_private.eligible_offers_internal(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer,titel text,regio text,vastgoedtype text,samenvatting text,
 vraagprijs numeric,jaarhuur numeric,oppervlakte numeric,verhuursituatie text,strategie text)
language sql stable security definer set search_path='' as $$
 select p.id,v.revision,v.titel,v.regio,v.vastgoedtype,v.samenvatting,v.vraagprijs,v.jaarhuur,v.oppervlakte,v.verhuursituatie,v.strategie
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;

create or replace function bito_portal_private.runtime_offers(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer,titel text,regio text,vastgoedtype text,samenvatting text,
 vraagprijs numeric,jaarhuur numeric,oppervlakte numeric,verhuursituatie text,strategie text)
language sql stable security definer set search_path='' as $$
 select p.id,v.revision,v.titel,v.regio,v.vastgoedtype,v.samenvatting,v.vraagprijs,v.jaarhuur,v.oppervlakte,v.verhuursituatie,v.strategie
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))

 and (case when bito_portal_private.has_versioned_terms(p.id) then bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='toegestaan'
 else exists(select 1 from bito_portal_private.agreement_policies ap where ap.publication_id=p.id and ap.revision=v.revision
   and (not ap.nda_required or exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p.id and e.revision=v.revision and e.kind='nda' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id))) end)
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;

create or replace function bito_portal_private.runtime_locked_offers(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer)
language sql stable security definer set search_path='' as $$
 select p.id,v.revision
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))

 and (case when bito_portal_private.has_versioned_terms(p.id) then bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='object_nda_verplicht'
 else exists(select 1 from bito_portal_private.agreement_policies ap where ap.publication_id=p.id and ap.revision=v.revision and ap.nda_required
 and not exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p.id and e.revision=v.revision and e.kind='nda' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id)) end)
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;

create or replace function bito_portal_private.runtime_v1_offer_page(p_issuer text,p_subject text,p_email text,p_after uuid,p_limit integer)
returns table(item jsonb) language sql stable security definer set search_path='' as $page$
 select to_jsonb(o)||jsonb_build_object('presentatie',jsonb_build_object(
 'oppervlakteType',v.kenmerken->'oppervlakteType','huurgrondslag',v.kenmerken->'huurgrondslag',
 'prijsconditie',v.kenmerken->'prijsconditie','peildatum',v.kenmerken->'peildatum',
 'rendementsbasisBevestigd',coalesce(v.kenmerken->'rendementsbasisBevestigd','false'::jsonb),
 'media',case when bito_portal_private.versioned_agreement_status(p_issuer,p_subject,o.id,o.revision,'media')='toegestaan'
 then coalesce((select jsonb_agg(to_jsonb(m)) from bito_portal_private.runtime_media_manifest(p_issuer,p_subject,o.id,o.revision) m where m.type='foto' and m.hoofdfoto),'[]'::jsonb)
 else '[]'::jsonb end))
 from (
 select p.id,v.revision,v.titel,v.regio,v.vastgoedtype,v.samenvatting,v.vraagprijs,v.jaarhuur,v.oppervlakte,v.verhuursituatie,v.strategie
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 25
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))


 and bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email)
 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='toegestaan'
 order by p.id limit least(greatest(coalesce(p_limit,0),0),25)
 ) o join bito_portal_private.publication_versions v on v.publication_id=o.id and v.revision=o.revision order by o.id
$page$;

create or replace function bito_portal_private.runtime_v1_locked_page(p_issuer text,p_subject text,p_email text,p_after uuid,p_limit integer)
returns table(id uuid,revision integer) language sql stable security definer set search_path='' as $locked$
 select p.id,v.revision
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and bito_portal_private.contact_is_current(a.relatie_id,a.contactpersoon_id)
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 25
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))


 and bito_portal_private.runtime_live_access(p_issuer,p_subject,p_email)

 and bito_portal_private.versioned_agreement_status(p_issuer,p_subject,p.id,v.revision,'detail')='object_nda_verplicht'
 order by p.id limit least(greatest(coalesce(p_limit,0),0),25)
$locked$;
-- The release trigger still validates audience, address and media permission.
-- All reads retain exact revision, recipient, contact and terms checks. The
-- active mandate check now enforces the real permission ID recorded at release.

-- Brochure generation is also bound to the exact active release.
grant execute on function bito_portal_private.exclusive_release_active(uuid,integer) to portal_ci_brochure_executor;
create or replace function bito_portal_private.runtime_brochure_input(p_id uuid,p_revision integer)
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

 where p.id=p_id and p.status='gepubliceerd' and v.revision=p_revision
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and exists(select 1 from bito_portal_private.settings where singleton and enabled)
 and not exists(select 1 from bito_portal_private.media_releases m left join bito_portal_private.prepared_media a on a.id=m.asset_id and a.active and a.digest=m.digest where m.publication_id=p.id and m.revision=v.revision and a.id is null)
 ) q
$$;
commit;
