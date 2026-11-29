\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
grant execute on function bito_portal_private.register_seller_permission(uuid,uuid,uuid,uuid,text,text,timestamptz,text,text,boolean,boolean,timestamptz,boolean) to portal_ci_mandate_executor;
-- Only linked active parties; not the investor-recipient options.
create function bito_portal_private.exclusive_mandate_parties(p_object uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'label',coalesce(nullif(r.label,''),'Relatie')) order by r.label,r.id),'[]'::jsonb)
 from public.objecten o join public.relaties r on r.id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id) and r.soft_deleted_at is null where o.id=p_object
$$;
create function bito_portal_private.runtime_mandate_command(p_actor uuid,p_object uuid,p_cmd jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare previous uuid; permission uuid; expected uuid; seller uuid; act text; agreed timestamptz; deadline timestamptz; p bito_portal_private.publications%rowtype; current_m bito_portal_private.exclusive_mandates%rowtype;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_cmd is null or jsonb_typeof(p_cmd)<>'object' or octet_length(p_cmd::text)>65536 or (p_cmd->>'objectId')::uuid is distinct from p_object then raise exception 'invalid_command';end if;
 act:=p_cmd->>'actie';expected:=(p_cmd->>'expectedMandate')::uuid;
 select * into p from bito_portal_private.publications where object_id=p_object for update;
 perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
 select * into current_m from bito_portal_private.exclusive_mandates where object_id=p_object order by registered_at desc,id desc limit 1;
 if current_m.id is distinct from expected then raise exception 'mandate_revision_conflict';end if;
 if act='mandaat_opzeggen' then
  if (select count(*) from jsonb_object_keys(p_cmd))<>4 or not(p_cmd ?& array['actie','objectId','expectedMandate','reden']) then raise exception 'invalid_command';end if;
  perform bito_portal_private.revoke_exclusive_mandate(p_actor,p_object,expected,p_cmd->>'reden');return expected;
 end if;
 if act is distinct from 'mandaat_registreren' or (select count(*) from jsonb_object_keys(p_cmd))<>17 or not(p_cmd ?& array['actie','objectId','expectedMandate','partijId','vorm','dagen','nawerkingMaanden','akkoordOp','uiterlijkPubliceren','tekst','uitzonderingen','bewijs','kanaal','niveau','locatie','media','gecontroleerd']) then raise exception 'invalid_command';end if;
 if p_cmd->'gecontroleerd' is distinct from 'true'::jsonb or p.status='gepubliceerd' then raise exception 'written_mandate_required';end if;
 seller:=(p_cmd->>'partijId')::uuid;
 if not exists(select 1 from public.objecten o join public.relaties r on r.id=seller and r.soft_deleted_at is null where o.id=p_object and seller in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)) then raise exception 'party_not_available';end if;
 if current_m.id is not null and current_m.revoked_at is null and ((current_m.first_release_at is null and (current_m.publish_by is null or current_m.publish_by>now())) or current_m.ends_at>now()) then raise exception 'active_mandate_exists';end if;
 if p_cmd->>'kanaal' not in ('email','whatsapp','overeenkomst') or p_cmd->>'kanaal' is null or jsonb_typeof(p_cmd->'media') is distinct from 'object' then raise exception 'written_mandate_required';end if;
 if (select count(*) from jsonb_object_keys(p_cmd->'media'))<>2 or jsonb_typeof(p_cmd->'media'->'fotos') is distinct from 'boolean' or jsonb_typeof(p_cmd->'media'->'documenten') is distinct from 'boolean' then raise exception 'invalid_command';end if;
 if coalesce(p_cmd->>'akkoordOp','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$' or (p_cmd->'uiterlijkPubliceren' is distinct from 'null'::jsonb and coalesce(p_cmd->>'uiterlijkPubliceren','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then raise exception 'invalid_command';end if;
 agreed:=(p_cmd->>'akkoordOp')::timestamp at time zone 'Europe/Amsterdam';
 deadline:=(((p_cmd->>'uiterlijkPubliceren')::date+1)::timestamp) at time zone 'Europe/Amsterdam';
 select id into previous from bito_portal_private.seller_permissions where object_id=p_object and revoked_at is null;
 permission:=bito_portal_private.register_seller_permission(p_actor,p_object,previous,seller,p_cmd->>'kanaal',p_cmd->>'bewijs',agreed,p_cmd->>'niveau',p_cmd->>'locatie',(p_cmd->'media'->>'fotos')::boolean,(p_cmd->'media'->>'documenten')::boolean,null,true);
 return bito_portal_private.register_exclusive_mandate(p_actor,p_object,case when current_m.revoked_at is null then current_m.id else null end,permission,p_cmd->>'vorm',(p_cmd->>'dagen')::integer,(p_cmd->>'nawerkingMaanden')::integer,agreed,deadline,p_cmd->>'tekst',p_cmd->>'uitzonderingen',p_cmd->>'bewijs',true);
end $$;
grant create on schema bito_portal_private to portal_ci_mandate_executor;
alter function bito_portal_private.exclusive_mandate_parties(uuid) owner to portal_ci_mandate_executor;
alter function bito_portal_private.runtime_mandate_command(uuid,uuid,jsonb) owner to portal_ci_mandate_executor;
revoke create on schema bito_portal_private from portal_ci_mandate_executor;
revoke all on function bito_portal_private.exclusive_mandate_parties(uuid),bito_portal_private.runtime_mandate_command(uuid,uuid,jsonb) from public,anon,authenticated,service_role,portal_ci_agreement_user,portal_ci_offer_reader,portal_ci_internal_publication;
grant execute on function bito_portal_private.exclusive_mandate_parties(uuid),bito_portal_private.runtime_mandate_command(uuid,uuid,jsonb) to portal_ci_publication_executor;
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
  'mandaat',bito_portal_private.exclusive_mandate_status(p_object),
  'mandaatPartijen',bito_portal_private.exclusive_mandate_parties(p_object),
  'relatieOpties',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'label',r.label) order by r.label,r.id) from (select distinct r.id,coalesce(nullif(r.label,''),'Relatie') label from public.relaties r join bito_portal_private.accounts a on a.relatie_id=r.id and a.status='goedgekeurd' join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief order by 2,1 limit 500) r),'[]'::jsonb),
  'accountOpties',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'label',a.label) order by a.label,a.id) from (select a.id,coalesce(nullif(r.label,''),'Account')||' · '||left(a.id::text,8) label from bito_portal_private.accounts a join public.relaties r on r.id=a.relatie_id join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief where a.status='goedgekeurd' order by 2,1 limit 500) a),'[]'::jsonb))
  ||case when p.id is null then '{}'::jsonb else jsonb_build_object('kenmerken',facts,'mediaSelectie',media,'mediaVoorselectie',d.media_voorselectie,'voorwaarden',d.voorwaarden,'brochureStatus',(select j.status from bito_portal_private.brochure_jobs j where j.publication_id=p.id and j.revision=p.released_revision and p.status='gepubliceerd')) end;
end $$;
commit;
) then raise exception 'invalid_command';end if;
 agreed:=(p_cmd->>'akkoordOp')::timestamp at time zone 'Europe/Amsterdam';
 deadline:=(((p_cmd->>'uiterlijkPubliceren')::date+1)::timestamp) at time zone 'Europe/Amsterdam';
 select id into previous from bito_portal_private.seller_permissions where object_id=p_object and revoked_at is null;
 permission:=bito_portal_private.register_seller_permission(p_actor,p_object,previous,seller,p_cmd->>'kanaal',p_cmd->>'bewijs',agreed,p_cmd->>'niveau',p_cmd->>'locatie',(p_cmd->'media'->>'fotos')::boolean,(p_cmd->'media'->>'documenten')::boolean,null,true);
 return bito_portal_private.register_exclusive_mandate(p_actor,p_object,case when current_m.revoked_at is null then current_m.id else null end,permission,p_cmd->>'vorm',(p_cmd->>'dagen')::integer,(p_cmd->>'nawerkingMaanden')::integer,agreed,deadline,p_cmd->>'tekst',p_cmd->>'uitzonderingen',p_cmd->>'bewijs',true);
end $$;
grant create on schema bito_portal_private to portal_ci_mandate_executor;
alter function bito_portal_private.exclusive_mandate_parties(uuid) owner to portal_ci_mandate_executor;
alter function bito_portal_private.runtime_mandate_command(uuid,uuid,jsonb) owner to portal_ci_mandate_executor;
revoke create on schema bito_portal_private from portal_ci_mandate_executor;
revoke all on function bito_portal_private.exclusive_mandate_parties(uuid),bito_portal_private.runtime_mandate_command(uuid,uuid,jsonb) from public,anon,authenticated,service_role,portal_ci_agreement_user,portal_ci_offer_reader,portal_ci_internal_publication;
grant execute on function bito_portal_private.exclusive_mandate_parties(uuid),bito_portal_private.runtime_mandate_command(uuid,uuid,jsonb) to portal_ci_publication_executor;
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
  'mandaat',bito_portal_private.exclusive_mandate_status(p_object),
  'mandaatPartijen',bito_portal_private.exclusive_mandate_parties(p_object),
  'relatieOpties',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'label',r.label) order by r.label,r.id) from (select distinct r.id,coalesce(nullif(r.label,''),'Relatie') label from public.relaties r join bito_portal_private.accounts a on a.relatie_id=r.id and a.status='goedgekeurd' join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief order by 2,1 limit 500) r),'[]'::jsonb),
  'accountOpties',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'label',a.label) order by a.label,a.id) from (select a.id,coalesce(nullif(r.label,''),'Account')||' · '||left(a.id::text,8) label from bito_portal_private.accounts a join public.relaties r on r.id=a.relatie_id join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief where a.status='goedgekeurd' order by 2,1 limit 500) a),'[]'::jsonb))
  ||case when p.id is null then '{}'::jsonb else jsonb_build_object('kenmerken',facts,'mediaSelectie',media,'mediaVoorselectie',d.media_voorselectie,'voorwaarden',d.voorwaarden,'brochureStatus',(select j.status from bito_portal_private.brochure_jobs j where j.publication_id=p.id and j.revision=p.released_revision and p.status='gepubliceerd')) end;
end $$;
commit;
