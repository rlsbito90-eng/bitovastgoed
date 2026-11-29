\set ON_ERROR_STOP on
-- Isolated disposable PostgreSQL fixture; never run against a CRM database.
begin;
create table public.objecten (id uuid primary key default gen_random_uuid());
create table public.object_pipeline (id uuid primary key default gen_random_uuid(), object_id uuid references public.objecten);
create table public.relaties (id uuid primary key default gen_random_uuid(), bedrijfsnaam text);
create table public.relatie_contactpersonen (id uuid primary key default gen_random_uuid(), relatie_id uuid not null references public.relaties, naam text, updated_at timestamptz not null default '2020-01-01');
create function public.test_contact_touch() returns trigger language plpgsql as $$begin new.updated_at=now();return new;end$$;
create trigger contact_touch before update on public.relatie_contactpersonen for each row execute function public.test_contact_touch();
alter table public.objecten enable row level security;
alter table public.object_pipeline enable row level security;
alter table public.relaties enable row level security;
alter table public.relatie_contactpersonen enable row level security;
insert into public.objecten(id) values('00000000-0000-0000-0000-000000000001');
insert into public.object_pipeline(object_id) values('00000000-0000-0000-0000-000000000001');
insert into public.relaties(id,bedrijfsnaam) values('00000000-0000-0000-0000-000000000002','Bedrijf A'),('00000000-0000-0000-0000-000000000003','Bedrijf B');
insert into public.relatie_contactpersonen(relatie_id,naam) values('00000000-0000-0000-0000-000000000002','Gelijke naam'),('00000000-0000-0000-0000-000000000003','Gelijke naam');
-- Synthetic roles mirror the relevant access boundary; no real account or data.
create role crm_fixture_internal nologin;
create role crm_fixture_external nologin;
grant usage on schema public to crm_fixture_internal,crm_fixture_external;
grant select,insert,update,delete on public.objecten,public.object_pipeline,public.relaties,public.relatie_contactpersonen to crm_fixture_internal,crm_fixture_external;
create policy internal_only on public.objecten for all to crm_fixture_internal using (true) with check (true);
create policy internal_only on public.object_pipeline for all to crm_fixture_internal using (true) with check (true);
create policy internal_only on public.relaties for all to crm_fixture_internal using (true) with check (true);
create policy internal_only on public.relatie_contactpersonen for all to crm_fixture_internal using (true) with check (true);
\ir ../../supabase/migrations/20261129163504_crm_commerciele_prioriteit_ondernemingen.sql
do $$
declare a uuid; b uuid;
begin
 if (select commerciele_prioriteit from public.objecten limit 1)<>'normaal' then raise exception 'object default'; end if;
 if (select commerciele_prioriteit from public.object_pipeline limit 1) is not null then raise exception 'candidate inheritance';end if;
 if exists(select 1 from public.relaties where handelsnamen<>'{}'::text[]) then raise exception 'alias default';end if;
 if exists(select 1 from public.relatie_contactpersonen where updated_at<>'2020-01-01'::timestamptz) then raise exception 'contact history touched by migration';end if;
 if (select count(distinct persoon_id) from public.relatie_contactpersonen)<>2 then raise exception 'contacts incorrectly merged';end if;
 select persoon_id into a from public.relatie_contactpersonen where relatie_id='00000000-0000-0000-0000-000000000002';
 select persoon_id into b from public.relatie_contactpersonen where relatie_id='00000000-0000-0000-0000-000000000003';
 update public.relatie_contactpersonen set persoon_id=a where persoon_id=b;
 if (select count(*) from public.relatie_contactpersonen where persoon_id=a)<>2 then raise exception 'cross-company link failed';end if;
 begin
 insert into public.relatie_contactpersonen(relatie_id,persoon_id,naam) values('00000000-0000-0000-0000-000000000002',a,'Duplicate');
 raise exception 'duplicate link allowed';
 exception when unique_violation then null;end;
 update public.relatie_contactpersonen set persoon_id=gen_random_uuid() where relatie_id='00000000-0000-0000-0000-000000000003';
 if (select count(distinct persoon_id) from public.relatie_contactpersonen)<>2 then raise exception 'unlink failed';end if;
 update public.objecten set commerciele_prioriteit='hoog';
 update public.object_pipeline set commerciele_prioriteit='normaal';
 update public.object_pipeline set commerciele_prioriteit=null;
 begin
 update public.objecten set commerciele_prioriteit='ongeldig';
 raise exception 'invalid priority accepted';
 exception when check_violation then null;end;
 begin
 update public.relaties set handelsnamen=array['Merk',null];
 raise exception 'null alias accepted';
 exception when check_violation then null;end;
 if (select count(*) from pg_class where relnamespace='public'::regnamespace and relname in ('objecten','object_pipeline','relaties','relatie_contactpersonen') and relrowsecurity)<>4 then raise exception 'RLS lost';end if;
end$$;
set local role crm_fixture_external;
do $$
begin
 if exists(select 1 from public.relatie_contactpersonen) or exists(select 1 from public.relaties) or exists(select 1 from public.objecten) or exists(select 1 from public.object_pipeline) then raise exception 'external role can read CRM rows';end if;
 begin
  insert into public.relaties(bedrijfsnaam,handelsnamen) values('Forbidden',array['Alias']);
  raise exception 'external insert accepted';
 exception when insufficient_privilege then null;end;
end$$;
reset role;
set local role crm_fixture_internal;
do $$
begin
 if (select count(*) from public.relatie_contactpersonen)<>2 then raise exception 'internal CRM access lost';end if;
 update public.relaties set handelsnamen=array['Merk A'] where bedrijfsnaam='Bedrijf A';
 if (select handelsnamen from public.relaties where bedrijfsnaam='Bedrijf A')<>array['Merk A'] then raise exception 'internal write blocked';end if;
end$$;
reset role;
rollback;
