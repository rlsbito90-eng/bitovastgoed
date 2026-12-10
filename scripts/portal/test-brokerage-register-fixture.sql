-- Disposable fixture. All IDs fictitious.
do $guard$ begin if current_database()<>'portal_ci' or current_user<>'postgres' then raise exception 'Wrong fixture';end if;end $guard$;
create role anon nologin;create role authenticated nologin;create role service_role nologin;
create schema auth;create schema bito_portal_private;
create table auth.users(id uuid primary key);
create table public.objecten(id uuid primary key,soft_deleted_at timestamptz,is_archived boolean not null default false);
create table public.relaties(id uuid primary key,soft_deleted_at timestamptz);
create table public.deals(id uuid primary key,object_id uuid not null,relatie_id uuid not null,soft_deleted_at timestamptz,is_archived boolean not null default false);
create table public.biedingen(id uuid primary key,object_id uuid not null,relatie_id uuid not null,deal_id uuid,currency text,bedrag numeric);
insert into auth.users values ('00000000-0000-4000-8000-000000000001');
insert into public.objecten(id) values ('00000000-0000-4000-8000-000000000010'),('00000000-0000-4000-8000-000000000011');
insert into public.relaties(id) values ('00000000-0000-4000-8000-000000000020'),('00000000-0000-4000-8000-000000000021'),('00000000-0000-4000-8000-000000000022');
insert into public.deals(id,object_id,relatie_id) values ('00000000-0000-4000-8000-000000000030','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000020'),('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000020');
insert into public.biedingen values ('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000030','EUR',2500000);

create table public.user_roles(user_id uuid not null references auth.users(id),role text not null,primary key(user_id,role));
insert into auth.users values ('00000000-0000-4000-8000-000000000002');
insert into public.user_roles values ('00000000-0000-4000-8000-000000000001','admin'),('00000000-0000-4000-8000-000000000002','user');
