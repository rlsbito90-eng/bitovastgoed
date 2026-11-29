\set ON_ERROR_STOP on
-- Synthetic PostgreSQL fixture only. No production migration.
begin;
do $$ begin
 if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;
end $$;
create table bito_portal_private.publication_drafts(
 publication_id uuid primary key references bito_portal_private.publications(id) on delete restrict,
 niveau text not null default 'besloten' check(niveau in ('openbaar','besloten','geselecteerd','vertrouwelijk')),
 inhoud jsonb not null default '{}' check(jsonb_typeof(inhoud)='object'),
 kenmerken jsonb not null default '{}' check(jsonb_typeof(kenmerken)='object'),
 toestemming_versie uuid,
 relaties uuid[] not null default '{}',
 accounts uuid[] not null default '{}'
);
create table bito_portal_private.publication_events(
 publication_id uuid not null references bito_portal_private.publications(id),
 revision integer not null,
 actie text not null check(actie in ('aanmaken','opslaan','opslaan_kenmerken','publiceren','pauzeren','archiveren')),
 actor_id uuid not null references auth.users(id),
 occurred_at timestamptz not null default now(),
 primary key(publication_id,revision)
);
create role portal_ci_publication_writer nologin noinherit nobypassrls;
create role portal_ci_publication_executor nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_publication_writer,portal_ci_publication_executor;
grant usage on schema public to portal_ci_publication_executor;
grant select(user_id,role) on public.user_roles to portal_ci_publication_executor;
grant select(id,portal_ci_beschikbaar,portal_ci_toestemming) on public.objecten to portal_ci_publication_executor;
create policy portal_ci_pub_object on public.objecten for select to portal_ci_publication_executor using(true);
alter table bito_portal_private.publication_drafts enable row level security;
alter table bito_portal_private.publication_events enable row level security;
revoke all on bito_portal_private.publication_drafts,bito_portal_private.publication_events from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_offer_reader;
grant select,insert,update on bito_portal_private.publications,bito_portal_private.publication_drafts to portal_ci_publication_executor;
grant insert on bito_portal_private.publication_versions,bito_portal_private.publication_relation_grants,bito_portal_private.publication_account_grants,bito_portal_private.publication_events to portal_ci_publication_executor;
create policy portal_ci_pub_write on bito_portal_private.publications for all to portal_ci_publication_executor using(true) with check(true);
create policy portal_ci_pub_draft on bito_portal_private.publication_drafts for all to portal_ci_publication_executor using(true) with check(true);
create policy portal_ci_pub_version_insert on bito_portal_private.publication_versions for insert to portal_ci_publication_executor with check(true);
create policy portal_ci_pub_relation_insert on bito_portal_private.publication_relation_grants for insert to portal_ci_publication_executor with check(true);
create policy portal_ci_pub_account_insert on bito_portal_private.publication_account_grants for insert to portal_ci_publication_executor with check(true);
create policy portal_ci_pub_event_insert on bito_portal_private.publication_events for insert to portal_ci_publication_executor with check(true);

-- Actor comes exclusively from a verified internal server identity, not HTTP body.
-- The writer can only execute this command, never select/update a table.
-- Draft save binds the consent version explicitly. Releasing requires the exact
-- saved revision, valid seller consent and currently available object.
create function bito_portal_private.runtime_publication_command(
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
   elsif jsonb_typeof(p_content->k) not in ('string','null') or length(p_content->>k)>case k when 'transactievoorwaarden' then 2000 when 'energielabel' then 10 when 'peildatum' then 10 else 200 end then raise exception 'invalid_fact';
   end if;
  end loop;
  if (p_content->>'oppervlakteType') not in ('BVO','VVO','GO','perceel') or (p_content->>'huurgrondslag') not in ('contractueel','feitelijk ontvangen','indicatief') or (p_content->>'prijsconditie') not in ('k.k.','v.o.n.') then raise exception 'invalid_fact';end if;
  if p_content->>'peildatum' is not null and ((p_content->>'peildatum')!~'^\\d{4}-\\d{2}-\\d{2}
  if p.status not in ('concept','gepauzeerd') then raise exception 'not_publishable';end if;
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  -- Public teaser requires a separate approved release; until implemented
  -- fail closed rather than implicitly making an open publication.
  if d.niveau='openbaar' then raise exception 'public_teaser_not_implemented';end if;
  if d.toestemming_versie is null or not exists(select 1 from public.objecten o where o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=d.toestemming_versie) then raise exception 'current_seller_consent_required';end if;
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
grant create on schema bito_portal_private to portal_ci_publication_executor;
alter function bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[]) owner to portal_ci_publication_executor;
revoke create on schema bito_portal_private from portal_ci_publication_executor;
revoke all on function bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[]) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_offer_reader;
grant execute on function bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[]) to portal_ci_publication_writer;
commit;
 or to_char((p_content->>'peildatum')::date,'YYYY-MM-DD')<>p_content->>'peildatum') then raise exception 'invalid_fact';end if;
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  if p_content->'rendementsbasisBevestigd'='true'::jsonb and ((p_content->>'huurgrondslag') is distinct from 'contractueel' or (p_content->>'prijsconditie') is distinct from 'k.k.' or p_content->>'peildatum' is null or coalesce((d.inhoud->>'vraagprijs')::numeric,0)<=0 or coalesce((d.inhoud->>'jaarhuur')::numeric,0)<=0) then raise exception 'invalid_yield_basis';end if;
  update bito_portal_private.publication_drafts set kenmerken=p_content where publication_id=p.id;
 elsif p_action='publiceren' then
  if p.status not in ('concept','gepauzeerd') then raise exception 'not_publishable';end if;
  select * into strict d from bito_portal_private.publication_drafts where publication_id=p.id;
  -- Public teaser requires a separate approved release; until implemented
  -- fail closed rather than implicitly making an open publication.
  if d.niveau='openbaar' then raise exception 'public_teaser_not_implemented';end if;
  if d.toestemming_versie is null or not exists(select 1 from public.objecten o where o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=d.toestemming_versie) then raise exception 'current_seller_consent_required';end if;
  if (d.niveau='geselecteerd' and cardinality(d.relaties)=0) or (d.niveau='vertrouwelijk' and cardinality(d.accounts)=0) then raise exception 'recipient_required';end if;
  insert into bito_portal_private.publication_versions(publication_id,revision,niveau,toestemming_versie,titel,regio,vastgoedtype,samenvatting,vraagprijs,jaarhuur,oppervlakte,verhuursituatie,strategie,released_by)
   values(p.id,next_revision,d.niveau,d.toestemming_versie,trim(d.inhoud->>'titel'),trim(d.inhoud->>'regio'),trim(d.inhoud->>'vastgoedtype'),trim(d.inhoud->>'samenvatting'),
   (d.inhoud->>'vraagprijs')::numeric,(d.inhoud->>'jaarhuur')::numeric,(d.inhoud->>'oppervlakte')::numeric,d.inhoud->>'verhuursituatie',d.inhoud->>'strategie',p_actor);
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
grant create on schema bito_portal_private to portal_ci_publication_executor;
alter function bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[]) owner to portal_ci_publication_executor;
revoke create on schema bito_portal_private from portal_ci_publication_executor;
revoke all on function bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[]) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_offer_reader;
grant execute on function bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[]) to portal_ci_publication_writer;
commit;
