-- CONCEPT ONLY: not a migration; never run on production as-is.
-- Dedicated private schema. External identity tokens are NOT CRM tokens.
-- No browser grants or exposed schema. No live accounts, no default enabled state.
begin;
create schema bito_portal_private;
revoke all on schema bito_portal_private from public, anon, authenticated, service_role;

create table bito_portal_private.settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into bito_portal_private.settings(singleton, enabled) values (true, false);

create table bito_portal_private.accounts (
  id uuid primary key default gen_random_uuid(),
  identity_issuer text not null check (length(identity_issuer) between 1 and 500),
  identity_subject text not null check (length(identity_subject) between 1 and 255),
  status text not null default 'in_beoordeling' check (status in ('in_beoordeling','goedgekeurd','afgewezen','opgeschort','ingetrokken')),
  relatie_id uuid references public.relaties(id) on delete restrict,
  contactpersoon_id uuid references public.relatie_contactpersonen(id) on delete restrict,
  approved_by uuid references auth.users(id) on delete restrict,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(identity_issuer, identity_subject),
  check (status <> 'goedgekeurd' or (relatie_id is not null and contactpersoon_id is not null and approved_by is not null and approved_at is not null))
);
create index portal_accounts_relatie_idx on bito_portal_private.accounts(relatie_id);
create index portal_accounts_contact_idx on bito_portal_private.accounts(contactpersoon_id);

create table bito_portal_private.access_events (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references bito_portal_private.accounts(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete restrict,
  event_type text not null check (event_type in ('aanvraag','goedgekeurd','afgewezen','opgeschort','ingetrokken','koppeling_gewijzigd')),
  occurred_at timestamptz not null default now()
);
create index portal_access_events_account_idx on bito_portal_private.access_events(account_id, occurred_at desc);

alter table bito_portal_private.settings enable row level security;
alter table bito_portal_private.accounts enable row level security;
alter table bito_portal_private.access_events enable row level security;
revoke all on all tables in schema bito_portal_private from public, anon, authenticated, service_role;
-- No access policies/grants yet. Later server role/RPC design must prove least
-- privilege, approval actor authorization, current contact belongs to relationship,
-- current identity verification, revocation and atomic audit logging.
-- Do not add schema to PostgREST exposed schemas. No real CRM credentials here.
commit;
