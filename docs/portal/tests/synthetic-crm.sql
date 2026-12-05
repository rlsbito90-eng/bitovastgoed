\set ON_ERROR_STOP on
-- Only for a disposable PostgreSQL 17 instance; never use a real CRM database.
do $$ begin
  if current_database() <> 'portal_ci' or exists(select 1 from pg_namespace where nspname='auth') then
    raise exception 'Not an empty disposable portal_ci database';
  end if;
end $$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
grant usage on schema auth to anon,authenticated;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable set search_path='' as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create table public.user_roles(user_id uuid not null references auth.users(id),role text not null,primary key(user_id,role));
create function public.is_intern_gebruiker(uid uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.user_roles r where r.user_id=uid and r.role in ('admin','medewerker'))
$$;
revoke all on function public.is_intern_gebruiker(uuid) from public;
grant execute on function public.is_intern_gebruiker(uuid) to authenticated;
insert into auth.users values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003');
insert into public.user_roles values ('00000000-0000-4000-8000-000000000001','admin'),('00000000-0000-4000-8000-000000000002','medewerker');
create table public.relaties(id uuid primary key, label text);
create table public.relatie_contactpersonen(id uuid primary key, relatie_id uuid references public.relaties(id), label text);
do $$
declare n text;
begin
 foreach n in array array['objecten','relaties','relatie_contactpersonen','object_pipeline','object_documenten','object_fotos','referentie_objecten','object_referenties','deal_referenties','acquisitie_checkins','acquisitie_copy_varianten','kadaster_producten','kadaster_budgetten','kadaster_kosten_events','crm_objectregistraties','crm_objectbronkoppelingen','vastgoedrekenen_bronimport_mapping_profielen','vastgoedrekenen_bronimport_runs','vastgoedrekenen_bronpakketten'] loop
  if n not in ('relaties','relatie_contactpersonen') then
   execute format('create table public.%I (id uuid primary key,label text)',n);
  end if;
  execute format('insert into public.%I (id,label) values ($1,$2)',n) using '00000000-0000-4000-8000-000000000010'::uuid,'synthetic';
  execute format('alter table public.%I enable row level security',n);
  execute format('grant select,insert,update,delete on public.%I to anon,authenticated',n);
  -- Deliberately broad policy to demonstrate restrictive guard.
  execute format('create policy synthetic_legacy_policy on public.%I for all to anon,authenticated using (true) with check (true)',n);
 end loop;
end $$;
