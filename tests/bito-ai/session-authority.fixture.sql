-- Only for disposable PostgreSQL test DB; never install fake auth into Supabase.
create schema auth;
create function auth.jwt() returns jsonb language sql stable security invoker as $$
  select nullif(current_setting('request.jwt.claims',true),'')::jsonb;
$$;
create function auth.uid() returns uuid language sql stable security invoker as $$
  select (auth.jwt()->>'sub')::uuid;
$$;
create table auth.sessions(id uuid primary key,user_id uuid not null,not_after timestamptz);
create type public.app_role as enum('admin','medewerker');
create table public.user_roles(user_id uuid not null,role public.app_role not null);
revoke all on schema auth from public,anon,authenticated,service_role;
grant usage on schema auth to authenticated;
grant execute on function auth.jwt(), auth.uid() to authenticated;
revoke all on table auth.sessions from public,anon,authenticated,service_role;
revoke all on table public.user_roles from public,anon,authenticated,service_role;
insert into public.user_roles values
 ('00000000-0000-4000-8000-000000000001','admin'),
 ('00000000-0000-4000-8000-000000000002','medewerker');
insert into auth.sessions values
 ('00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000001',null),
 ('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000002',null),
 ('00000000-0000-4000-8000-000000000103','00000000-0000-4000-8000-000000000001',statement_timestamp()-interval '1 minute');
