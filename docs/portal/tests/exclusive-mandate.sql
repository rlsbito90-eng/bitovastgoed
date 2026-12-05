\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- No production migration. Explicit, written seller approval is distinct
-- from general seller permission. No implied seller fee, penalty or renewal.
-- Actual CRM party column names; synthetic fixture only.
alter table public.objecten add column eigenaar_relatie_id uuid references public.relaties(id),add column verkoper_relatie_id uuid references public.relaties(id),add column aanbieder_relatie_id uuid references public.relaties(id);
create table bito_portal_private.exclusive_mandates(
 id uuid primary key default gen_random_uuid(),
 object_id uuid not null references public.objecten(id),
 permission_id uuid not null references bito_portal_private.seller_permissions(id),
 party_id uuid not null references public.relaties(id),
 scope text not null check(scope in ('publicatie','volledig')),
 duration_days integer not null check(duration_days in (14,30,45,60,90)),
 tail_months integer not null check(tail_months between 0 and 12),
 agreed_at timestamptz not null,
 publish_by timestamptz check(publish_by>agreed_at),
 terms text not null check(length(trim(terms)) between 1 and 12000),
 terms_hash text not null check(terms_hash ~ '^[0-9a-f]{64}$'),
 exceptions text not null default '' check(length(exceptions)<=3000),
 evidence_ref text not null check(length(trim(evidence_ref)) between 1 and 500),
 registered_by uuid not null references auth.users(id),registered_at timestamptz not null default now(),
 first_release_at timestamptz,ends_at timestamptz,
 revoked_at timestamptz,revoked_by uuid references auth.users(id),revoke_reason text,
 check((first_release_at is null and ends_at is null) or (first_release_at is not null and ends_at>first_release_at)),
 check((revoked_at is null and revoked_by is null and revoke_reason is null) or (revoked_at is not null and revoked_by is not null and length(trim(revoke_reason)) between 1 and 500))
);
create unique index exclusive_mandate_one_current on bito_portal_private.exclusive_mandates(object_id) where revoked_at is null;
create table bito_portal_private.exclusive_release_pins(
 publication_id uuid not null,revision integer not null,
 mandate_id uuid not null references bito_portal_private.exclusive_mandates(id),
 primary key(publication_id,revision),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision)
);
alter table bito_portal_private.exclusive_mandates enable row level security;
alter table bito_portal_private.exclusive_release_pins enable row level security;
create role portal_ci_mandate_executor nologin noinherit nobypassrls;
create role portal_ci_mandate_writer nologin noinherit nobypassrls;
grant usage on schema public,bito_portal_private to portal_ci_mandate_executor;
grant usage on schema bito_portal_private to portal_ci_mandate_writer;
grant select(user_id,role) on public.user_roles to portal_ci_mandate_executor;
grant select(id,label,soft_deleted_at) on public.relaties to portal_ci_mandate_executor;
grant select(id,eigenaar_relatie_id,verkoper_relatie_id,aanbieder_relatie_id) on public.objecten to portal_ci_mandate_executor;
grant select on bito_portal_private.seller_permissions,bito_portal_private.publications,bito_portal_private.media_drafts to portal_ci_mandate_executor;
grant update(revision) on bito_portal_private.publications to portal_ci_mandate_executor;
create policy mandate_party_read on public.relaties for select to portal_ci_mandate_executor using(true);
create policy mandate_object_read on public.objecten for select to portal_ci_mandate_executor using(true);
create policy mandate_permission_read on bito_portal_private.seller_permissions for select to portal_ci_mandate_executor using(true);
create policy mandate_pub_read on bito_portal_private.publications for select to portal_ci_mandate_executor using(true);
create policy mandate_pub_lock on bito_portal_private.publications for update to portal_ci_mandate_executor using(true) with check(true);
create policy mandate_media_read on bito_portal_private.media_drafts for select to portal_ci_mandate_executor using(true);
grant execute on function bito_portal_private.crm_object_available(uuid),bito_portal_private.seller_permission_allows(uuid,uuid,text,text,boolean,boolean) to portal_ci_mandate_executor;
grant execute on function bito_portal_private.runtime_publication_command(uuid,text,uuid,uuid,integer,text,jsonb,uuid,uuid[],uuid[]) to portal_ci_mandate_executor;
grant select,insert on bito_portal_private.exclusive_mandates,bito_portal_private.exclusive_release_pins to portal_ci_mandate_executor;
grant update(first_release_at,ends_at,revoked_at,revoked_by,revoke_reason) on bito_portal_private.exclusive_mandates to portal_ci_mandate_executor;
create policy mandate_records on bito_portal_private.exclusive_mandates for all to portal_ci_mandate_executor using(true) with check(true);
create policy mandate_pins on bito_portal_private.exclusive_release_pins for all to portal_ci_mandate_executor using(true) with check(true);
-- Internal registration requires actual evidence and exact text, not a checkbox
-- that purports to be seller signature. Digital seller signing is a later step.
create function bito_portal_private.register_exclusive_mandate(p_actor uuid,p_object uuid,p_expected uuid,p_permission uuid,p_scope text,p_days integer,p_tail integer,p_agreed timestamptz,p_publish_by timestamptz,p_terms text,p_exceptions text,p_evidence text,p_verified boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare p bito_portal_private.publications%rowtype; m bito_portal_private.exclusive_mandates%rowtype; s bito_portal_private.seller_permissions%rowtype; result uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_verified is distinct from true or p_agreed is null or p_agreed>now() or (p_publish_by is not null and (not isfinite(p_publish_by) or p_publish_by<=now() or p_publish_by<=p_agreed or p_publish_by>p_agreed+interval '90 days')) or p_terms is null or length(trim(p_terms)) not between 1 and 12000 or p_evidence is null or length(trim(p_evidence)) not between 1 and 500 or p_exceptions is null or length(p_exceptions)>3000 then raise exception 'written_mandate_required';end if;
 if not bito_portal_private.crm_object_available(p_object) then raise exception 'object_not_available';end if;
 -- Same lock order as release: publication row then object-level consent lock.
 select * into p from bito_portal_private.publications where object_id=p_object for update;
 perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
 if p.status='gepubliceerd' then raise exception 'pause_before_new_mandate';end if;
 select * into m from bito_portal_private.exclusive_mandates where object_id=p_object and revoked_at is null;
 if m.id is distinct from p_expected then raise exception 'mandate_revision_conflict';end if;
 if m.id is not null then
  if (m.first_release_at is null and (m.publish_by is null or m.publish_by>now())) or (m.ends_at>now()) then raise exception 'active_mandate_exists';end if;
  update bito_portal_private.exclusive_mandates set revoked_at=now(),revoked_by=p_actor,revoke_reason='Verlopen mandaat vervangen door nieuw akkoord' where id=m.id;
 end if;
 select * into s from bito_portal_private.seller_permissions where id=p_permission and object_id=p_object and revoked_at is null and (expires_at is null or expires_at>now()) and channel in ('email','whatsapp','overeenkomst');
 if not found or not exists(select 1 from public.relaties where id=s.party_id and soft_deleted_at is null) or not exists(select 1 from public.objecten o where o.id=p_object and s.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)) then raise exception 'current_seller_consent_required';end if;
 insert into bito_portal_private.exclusive_mandates(object_id,permission_id,party_id,scope,duration_days,tail_months,agreed_at,publish_by,terms,terms_hash,exceptions,evidence_ref,registered_by)
 values(p_object,p_permission,s.party_id,p_scope,p_days,p_tail,p_agreed,p_publish_by,p_terms,encode(sha256(convert_to(p_terms,'UTF8')),'hex'),p_exceptions,trim(p_evidence),p_actor) returning id into result;
 return result;
end $$;
create function bito_portal_private.exclusive_mandate_status(p_object uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce((select jsonb_build_object('id',m.id,'status',case when m.revoked_at is not null then 'opgezegd' when (m.first_release_at is null and m.publish_by<=now()) or m.ends_at<=now() then 'verlopen' when s.revoked_at is not null or (s.expires_at is not null and s.expires_at<=now()) or r.soft_deleted_at is not null then 'toestemming_vervallen' when m.first_release_at is null then 'akkoord' else 'actief' end,'vorm',m.scope,'dagen',m.duration_days,'nawerkingMaanden',m.tail_months,'partij',r.label,'akkoordOp',m.agreed_at,'uiterlijkPubliceren',m.publish_by,'start',m.first_release_at,'einde',m.ends_at,'opgezegdOp',m.revoked_at,'reden',m.revoke_reason)
 from bito_portal_private.exclusive_mandates m join bito_portal_private.seller_permissions s on s.id=m.permission_id join public.relaties r on r.id=m.party_id where m.object_id=p_object order by m.registered_at desc,m.id desc limit 1),'{"status":"ontbreekt"}'::jsonb)
$$;
create function bito_portal_private.revoke_exclusive_mandate(p_actor uuid,p_object uuid,p_expected uuid,p_reason text)
returns boolean language plpgsql security definer set search_path='' as $$
declare p bito_portal_private.publications%rowtype; n integer;
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role in ('admin','medewerker')) then raise exception 'internal_actor_required' using errcode='42501';end if;
 if p_reason is null or length(trim(p_reason)) not between 1 and 500 then raise exception 'reason_required';end if;
 select * into p from bito_portal_private.publications where object_id=p_object for update;
 perform pg_advisory_xact_lock(hashtextextended(p_object::text,739127));
 update bito_portal_private.exclusive_mandates set revoked_at=now(),revoked_by=p_actor,revoke_reason=trim(p_reason) where id=p_expected and object_id=p_object and revoked_at is null;
 get diagnostics n=row_count;if n<>1 then raise exception 'mandate_revision_conflict';end if;
 if p.status='gepubliceerd' then perform bito_portal_private.runtime_publication_command(p_actor,'pauzeren',p.id,null,p.revision);end if;
 return true;
end $$;
-- Every release must pin the exact approved mandate. Preparation starts at
-- agreed_at, public duration begins at the first release (Dutch local calendar).
create function bito_portal_private.pin_exclusive_mandate()
returns trigger language plpgsql security definer set search_path='' as $$
declare obj uuid; m bito_portal_private.exclusive_mandates%rowtype; images boolean; docs boolean;
begin
 select object_id into strict obj from bito_portal_private.publications where id=new.publication_id;
 perform pg_advisory_xact_lock(hashtextextended(obj::text,739127));
 select * into m from bito_portal_private.exclusive_mandates where object_id=obj and revoked_at is null for update;
 if not found or (m.first_release_at is null and m.publish_by<=now()) or m.ends_at<=now() then raise exception 'exclusive_mandate_required';end if;
 select coalesce(bool_or(media_type='foto'),false),coalesce(bool_or(media_type<>'foto'),false) into images,docs from bito_portal_private.media_drafts where publication_id=new.publication_id;
 if not exists(select 1 from public.objecten o where o.id=obj and m.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)) or not bito_portal_private.seller_permission_allows(obj,m.permission_id,new.niveau,case when new.kenmerken->>'adres' is not null then 'adres' else 'regio' end,images,docs) then raise exception 'current_seller_consent_required';end if;
 if m.first_release_at is null then
  update bito_portal_private.exclusive_mandates set first_release_at=now(),ends_at=((now() at time zone 'Europe/Amsterdam')+make_interval(days=>m.duration_days)) at time zone 'Europe/Amsterdam' where id=m.id;
 end if;
 insert into bito_portal_private.exclusive_release_pins(publication_id,revision,mandate_id) values(new.publication_id,new.revision,m.id);
 return new;
end $$;
create function bito_portal_private.exclusive_release_active(p_id uuid,p_revision integer)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from bito_portal_private.exclusive_release_pins x join bito_portal_private.exclusive_mandates m on m.id=x.mandate_id join bito_portal_private.publications p on p.id=x.publication_id and p.object_id=m.object_id join bito_portal_private.seller_permissions s on s.id=m.permission_id and s.object_id=m.object_id and s.party_id=m.party_id join public.relaties r on r.id=m.party_id and r.soft_deleted_at is null where x.publication_id=p_id and x.revision=p_revision and m.revoked_at is null and m.first_release_at<=now() and m.ends_at>now() and s.revoked_at is null and (s.expires_at is null or s.expires_at>now()) and bito_portal_private.crm_object_available(m.object_id) and exists(select 1 from public.objecten o where o.id=m.object_id and m.party_id in (o.eigenaar_relatie_id,o.verkoper_relatie_id,o.aanbieder_relatie_id)))
$$;
grant create on schema bito_portal_private to portal_ci_mandate_executor;
alter function bito_portal_private.register_exclusive_mandate(uuid,uuid,uuid,uuid,text,integer,integer,timestamptz,timestamptz,text,text,text,boolean) owner to portal_ci_mandate_executor;
alter function bito_portal_private.revoke_exclusive_mandate(uuid,uuid,uuid,text) owner to portal_ci_mandate_executor;
alter function bito_portal_private.exclusive_mandate_status(uuid) owner to portal_ci_mandate_executor;
alter function bito_portal_private.pin_exclusive_mandate() owner to portal_ci_mandate_executor;
alter function bito_portal_private.exclusive_release_active(uuid,integer) owner to portal_ci_mandate_executor;
revoke create on schema bito_portal_private from portal_ci_mandate_executor;
revoke all on function bito_portal_private.register_exclusive_mandate(uuid,uuid,uuid,uuid,text,integer,integer,timestamptz,timestamptz,text,text,text,boolean),bito_portal_private.revoke_exclusive_mandate(uuid,uuid,uuid,text),bito_portal_private.exclusive_mandate_status(uuid),bito_portal_private.pin_exclusive_mandate(),bito_portal_private.exclusive_release_active(uuid,integer) from public,anon,authenticated,service_role,portal_ci_agreement_user,portal_ci_offer_reader,portal_ci_internal_publication;
grant execute on function bito_portal_private.register_exclusive_mandate(uuid,uuid,uuid,uuid,text,integer,integer,timestamptz,timestamptz,text,text,text,boolean),bito_portal_private.revoke_exclusive_mandate(uuid,uuid,uuid,text) to portal_ci_mandate_writer;
grant execute on function bito_portal_private.exclusive_mandate_status(uuid) to portal_ci_publication_executor;
grant execute on function bito_portal_private.exclusive_release_active(uuid,integer) to portal_ci_offer_executor;
create trigger pin_exclusive_mandate after insert on bito_portal_private.publication_versions for each row execute function bito_portal_private.pin_exclusive_mandate();
create or replace function bito_portal_private.eligible_offers_internal(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer,titel text,regio text,vastgoedtype text,samenvatting text,
 vraagprijs numeric,jaarhuur numeric,oppervlakte numeric,verhuursituatie text,strategie text)
language sql stable security definer set search_path='' as $$
 select p.id,v.revision,v.titel,v.regio,v.vastgoedtype,v.samenvatting,v.vraagprijs,v.jaarhuur,v.oppervlakte,v.verhuursituatie,v.strategie
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and c.portal_ci_actief
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join public.objecten o on o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=v.toestemming_versie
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
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and c.portal_ci_actief
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join public.objecten o on o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=v.toestemming_versie
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))
 and exists(select 1 from bito_portal_private.agreement_policies ap where ap.publication_id=p.id and ap.revision=v.revision
   and (not ap.nda_required or exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p.id and e.revision=v.revision and e.kind='nda' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id)))
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;
create or replace function bito_portal_private.runtime_locked_offers(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
returns table(id uuid,revision integer)
language sql stable security definer set search_path='' as $$
 select p.id,v.revision
 from bito_portal_private.settings s
 join bito_portal_private.accounts a on a.identity_issuer=s.test_issuer and a.identity_issuer=p_issuer and a.identity_subject=p_subject
 join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=a.relatie_id and c.portal_ci_actief
 cross join bito_portal_private.publications p
 join bito_portal_private.publication_versions v on v.publication_id=p.id and v.revision=p.released_revision
 join public.objecten o on o.id=p.object_id and o.portal_ci_beschikbaar and o.portal_ci_toestemming=v.toestemming_versie
 where s.singleton and s.enabled and a.status='goedgekeurd' and p.status='gepubliceerd'
 and bito_portal_private.exclusive_release_active(p.id,v.revision)
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))
 and exists(select 1 from bito_portal_private.agreement_policies ap where ap.publication_id=p.id and ap.revision=v.revision and ap.nda_required
 and not exists(select 1 from bito_portal_private.agreement_acceptances e where e.publication_id=p.id and e.revision=v.revision and e.kind='nda' and e.account_id=a.id and e.relation_id=a.relatie_id and e.contact_id=a.contactpersoon_id))
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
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
  'mandaat',bito_portal_private.exclusive_mandate_status(p_object),
  'relatieOpties',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'label',r.label) order by r.label,r.id) from (select distinct r.id,coalesce(nullif(r.label,''),'Relatie') label from public.relaties r join bito_portal_private.accounts a on a.relatie_id=r.id and a.status='goedgekeurd' join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief order by 2,1 limit 500) r),'[]'::jsonb),
  'accountOpties',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'label',a.label) order by a.label,a.id) from (select a.id,coalesce(nullif(r.label,''),'Account')||' · '||left(a.id::text,8) label from bito_portal_private.accounts a join public.relaties r on r.id=a.relatie_id join public.relatie_contactpersonen c on c.id=a.contactpersoon_id and c.relatie_id=r.id and c.portal_ci_actief where a.status='goedgekeurd' order by 2,1 limit 500) a),'[]'::jsonb))
  ||case when p.id is null then '{}'::jsonb else jsonb_build_object('kenmerken',facts,'mediaSelectie',media,'mediaVoorselectie',d.media_voorselectie,'voorwaarden',d.voorwaarden,'brochureStatus',(select j.status from bito_portal_private.brochure_jobs j where j.publication_id=p.id and j.revision=p.released_revision and p.status='gepubliceerd')) end;
end $$;
commit;
