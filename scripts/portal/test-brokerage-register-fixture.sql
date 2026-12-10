-- Disposable fixture. All IDs fictitious.
do $guard$ begin if current_database()<>'portal_ci' or current_user<>'postgres' then raise exception 'Wrong fixture';end if;end $guard$;
create role anon nologin;create role authenticated nologin;create role service_role nologin;
create schema auth;create schema bito_portal_private;
create table auth.users(id uuid primary key);
create table public.objecten(id uuid primary key,soft_deleted_at timestamptz,is_archived boolean not null default false);
create table public.relaties(id uuid primary key,soft_deleted_at timestamptz);
create table public.deals(id uuid primary key,object_id uuid not null,relatie_id uuid not null,soft_deleted_at timestamptz,is_archived boolean not null default false);
create table public.biedingen(id uuid primary key,object_id uuid not null,relatie_id uuid not null,deal_id uuid,currency text,bedrag bigint);
insert into auth.users values ('00000000-0000-4000-8000-000000000001');
insert into public.objecten(id) values ('00000000-0000-4000-8000-000000000010'),('00000000-0000-4000-8000-000000000011');
insert into public.relaties(id) values ('00000000-0000-4000-8000-000000000020'),('00000000-0000-4000-8000-000000000021'),('00000000-0000-4000-8000-000000000022');
insert into public.deals(id,object_id,relatie_id) values ('00000000-0000-4000-8000-000000000030','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000020'),('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000020');
insert into public.biedingen values ('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000030','EUR',2500000);

create type public.app_role as enum('admin','medewerker');
create table public.user_roles(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id),role public.app_role not null,unique(user_id,role));
insert into auth.users values ('00000000-0000-4000-8000-000000000002');
insert into public.user_roles(user_id,role) values ('00000000-0000-4000-8000-000000000001','admin'),('00000000-0000-4000-8000-000000000002','medewerker');

-- Production catalogue checked 10 December 2026: all five source tables have
-- RLS enabled, not forced. Synthetic extra columns detect unintended broad reads.
alter table public.objecten add column eigenaar_relatie_id uuid;
alter table public.relaties add column review_unrelated_private text default 'synthetic';
alter table public.deals add column review_unrelated_private text default 'synthetic';
alter table public.biedingen add column review_unrelated_private text default 'synthetic';
alter table public.objecten add column review_unrelated_private text default 'synthetic';
alter table public.user_roles enable row level security;
alter table public.objecten enable row level security;
alter table public.relaties enable row level security;
alter table public.deals enable row level security;
alter table public.biedingen enable row level security;
-- A pre-existing unrelated policy is deliberately retained; new roles cannot
-- inherit its permissions. These are synthetic stand-ins, not live policies.
grant select on public.objecten,public.relaties,public.deals,public.biedingen to authenticated;
create policy review_existing_object_policy on public.objecten for select to authenticated using(false);
create policy review_existing_relation_policy on public.relaties for select to authenticated using(false);
create policy review_existing_deal_policy on public.deals for select to authenticated using(false);
create policy review_existing_bid_policy on public.biedingen for select to authenticated using(false);
