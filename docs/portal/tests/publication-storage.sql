\set ON_ERROR_STOP on
-- Disposable test only. CRM live status and consent source must be reconciled
-- with the actual production schema before a migration is prepared.
begin;
do $$ begin
 if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;
end $$;
alter table public.objecten add column portal_ci_beschikbaar boolean not null default false;
alter table public.objecten add column portal_ci_toestemming uuid;
create table bito_portal_private.publications(
 id uuid primary key default gen_random_uuid(),
 object_id uuid not null unique references public.objecten(id) on delete restrict,
 status text not null default 'concept' check(status in ('concept','gepubliceerd','gepauzeerd','gearchiveerd')),
 revision integer not null default 0 check(revision>=0),
 released_revision integer,
 check(status<>'gepubliceerd' or released_revision is not null),
 check(released_revision is null or released_revision<=revision)
);
-- A release is a separate version, not a copy of a complete object record.
create table bito_portal_private.publication_versions(
 publication_id uuid not null references bito_portal_private.publications(id) on delete restrict,
 revision integer not null check(revision>0),
 niveau text not null check(niveau in ('openbaar','besloten','geselecteerd','vertrouwelijk')),
 toestemming_versie uuid not null,
 titel text not null check(length(trim(titel)) between 1 and 160),
 regio text not null check(length(trim(regio)) between 1 and 120),
 vastgoedtype text not null check(length(trim(vastgoedtype)) between 1 and 100),
 samenvatting text not null check(length(trim(samenvatting)) between 1 and 6000),
 vraagprijs numeric(18,2) check(vraagprijs>=0),
 jaarhuur numeric(18,2) check(jaarhuur>=0),
 oppervlakte numeric(12,2) check(oppervlakte>=0),
 verhuursituatie text check(length(verhuursituatie)<=150),
 strategie text check(length(strategie)<=200),
 kenmerken jsonb not null default '{}' check(jsonb_typeof(kenmerken)='object'),
 released_at timestamptz not null default now(),
 released_by uuid not null references auth.users(id),
 primary key(publication_id,revision)
);
alter table bito_portal_private.publications add foreign key(id,released_revision) references bito_portal_private.publication_versions(publication_id,revision);
create table bito_portal_private.publication_relation_grants(
 publication_id uuid not null, revision integer not null,
 relatie_id uuid not null references public.relaties(id),
 primary key(publication_id,revision,relatie_id),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision)
);
create table bito_portal_private.publication_account_grants(
 publication_id uuid not null, revision integer not null,
 account_id uuid not null references bito_portal_private.accounts(id),
 primary key(publication_id,revision,account_id),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision)
);
create role portal_ci_offer_reader nologin noinherit nobypassrls;
create role portal_ci_offer_executor nologin noinherit nobypassrls;
grant usage on schema bito_portal_private to portal_ci_offer_reader,portal_ci_offer_executor;
grant usage on schema public to portal_ci_offer_executor;
grant select on bito_portal_private.settings,bito_portal_private.accounts to portal_ci_offer_executor;
create policy portal_ci_offer_settings on bito_portal_private.settings for select to portal_ci_offer_executor using(true);
create policy portal_ci_offer_accounts on bito_portal_private.accounts for select to portal_ci_offer_executor using(true);
grant select(id,relatie_id,portal_ci_actief) on public.relatie_contactpersonen to portal_ci_offer_executor;
create policy portal_ci_offer_contact on public.relatie_contactpersonen for select to portal_ci_offer_executor using(true);
grant select(id,portal_ci_beschikbaar,portal_ci_toestemming) on public.objecten to portal_ci_offer_executor;
create policy portal_ci_offer_object on public.objecten for select to portal_ci_offer_executor using(true);
do $$
declare t text;
begin
 foreach t in array array['publications','publication_versions','publication_relation_grants','publication_account_grants'] loop
  execute format('alter table bito_portal_private.%I enable row level security',t);
  execute format('revoke all on bito_portal_private.%I from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review,portal_ci_offer_reader',t);
  execute format('grant select on bito_portal_private.%I to portal_ci_offer_executor',t);
  execute format('create policy portal_ci_offer_select on bito_portal_private.%I for select to portal_ci_offer_executor using(true)',t);
 end loop;
end $$;
-- Trusted backend only: issuer/subject come from verified provider identity.
-- A single statement evaluates current access and filters BEFORE pagination.
-- No object ID, account ID, grants, seller permission or internal notes returned.
create function bito_portal_private.runtime_offers(p_issuer text,p_subject text,p_after uuid,p_detail uuid,p_limit integer)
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
 and p_limit between 1 and 50 and (p_detail is null or (p_after is null and p.id=p_detail))
 and (p_after is null or p.id>p_after)
 and (v.niveau in ('openbaar','besloten')
 or (v.niveau='geselecteerd' and exists(select 1 from bito_portal_private.publication_relation_grants g where g.publication_id=p.id and g.revision=v.revision and g.relatie_id=a.relatie_id))
 or (v.niveau='vertrouwelijk' and exists(select 1 from bito_portal_private.publication_account_grants g where g.publication_id=p.id and g.revision=v.revision and g.account_id=a.id)))
 order by p.id limit least(greatest(coalesce(p_limit,0),0),50)
$$;
grant create on schema bito_portal_private to portal_ci_offer_executor;
alter function bito_portal_private.runtime_offers(text,text,uuid,uuid,integer) owner to portal_ci_offer_executor;
revoke create on schema bito_portal_private from portal_ci_offer_executor;
revoke all on function bito_portal_private.runtime_offers(text,text,uuid,uuid,integer) from public,anon,authenticated,service_role,portal_ci_registration,portal_ci_review;
grant execute on function bito_portal_private.runtime_offers(text,text,uuid,uuid,integer) to portal_ci_offer_reader;
commit;
