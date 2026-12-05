-- REVIEW CANDIDATE 06 — private schema only; not a production migration.
-- No public CRM DDL, records, login roles, grants to runtime workers or service
-- connections. Runtime and actual public CRM compatibility require review.
-- Source definitions: request-budget.sql, offer-email-preferences.sql.
create table bito_portal_private.request_budgets(
 surface text not null check(surface in ('crm','portal','seller')),
 window_start timestamptz not null,
 client_key text not null check(client_key='*' or client_key~'^[a-f0-9]{64}$'),
 used integer not null check(used between 1 and 600),
 primary key(surface,window_start,client_key)
);

create table bito_portal_private.offer_email_preferences(
 account_id uuid not null references bito_portal_private.accounts(id) on delete restrict,
 account_revision integer not null check(account_revision>=0),
 version integer not null check(version>0),
 new_offer boolean not null,
 weekly_digest boolean not null,
 changed_at timestamptz not null default now(),
 primary key(account_id,account_revision,version)
);

alter table bito_portal_private.request_budgets enable row level security;
revoke all on bito_portal_private.request_budgets from public,anon,authenticated,service_role;
alter table bito_portal_private.offer_email_preferences enable row level security;
revoke all on bito_portal_private.offer_email_preferences from public,anon,authenticated,service_role;
