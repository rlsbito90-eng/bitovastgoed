-- REVIEW CANDIDATE 02 — publication and seller authority tables only.
-- Not a deployable migration. Requires candidate 01 within the same controlled
-- disposable rehearsal. No legacy runtime, no CRM columns, no automatic consent.
create table bito_portal_private.seller_permissions(
 id uuid primary key default gen_random_uuid(),
 object_id uuid not null references public.objecten(id),
 party_id uuid not null references public.relaties(id),
 channel text not null check(channel in ('email','whatsapp','overeenkomst','mondeling')),
 evidence_ref text not null check(length(trim(evidence_ref)) between 1 and 500),
 confirmed_at timestamptz not null,
 registered_by uuid not null references auth.users(id),
 registered_at timestamptz not null default now(),
 audience text not null check(audience in ('besloten','geselecteerd','vertrouwelijk')),
 location_scope text not null check(location_scope in ('verborgen','regio','plaats','adres')),
 allow_images boolean not null,
 allow_documents boolean not null,
 expires_at timestamptz,
 revoked_at timestamptz,
 revoked_by uuid references auth.users(id),
 revoke_reason text check(length(trim(revoke_reason)) between 1 and 500),
 unique(id,object_id,party_id),
 check(expires_at is null or expires_at>confirmed_at),
 check((revoked_at is null and revoked_by is null and revoke_reason is null) or (revoked_at is not null and revoked_by is not null and revoke_reason is not null))
);
create unique index seller_permission_one_current on bito_portal_private.seller_permissions(object_id) where revoked_at is null;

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
 toestemming_versie uuid not null references bito_portal_private.seller_permissions(id) on delete restrict,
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
 start_mode text not null default 'publicatie' check(start_mode in ('publicatie','akkoord','handmatig')),
 contract_start_at timestamptz,
 first_release_at timestamptz,ends_at timestamptz,
 revoked_at timestamptz,revoked_by uuid references auth.users(id),revoke_reason text,
 foreign key(permission_id,object_id,party_id) references bito_portal_private.seller_permissions(id,object_id,party_id) on delete restrict,
 check((start_mode='publicatie' and contract_start_at is null and ((first_release_at is null and ends_at is null) or (first_release_at is not null and ends_at is not null and ends_at>first_release_at))) or (start_mode in ('akkoord','handmatig') and contract_start_at is not null and contract_start_at>=agreed_at and ends_at is not null and ends_at>contract_start_at and (first_release_at is null or first_release_at>=contract_start_at) and (start_mode<>'akkoord' or contract_start_at=agreed_at))),
 check((revoked_at is null and revoked_by is null and revoke_reason is null) or (revoked_at is not null and revoked_by is not null and revoke_reason is not null and length(trim(revoke_reason)) between 1 and 500))
);
create unique index exclusive_mandate_one_current on bito_portal_private.exclusive_mandates(object_id) where revoked_at is null;
create table bito_portal_private.exclusive_release_pins(
 publication_id uuid not null,revision integer not null,
 mandate_id uuid not null references bito_portal_private.exclusive_mandates(id),
 primary key(publication_id,revision),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision)
);

alter table bito_portal_private.seller_permissions enable row level security;
revoke all on bito_portal_private.seller_permissions from public,anon,authenticated,service_role;
alter table bito_portal_private.publications enable row level security;
revoke all on bito_portal_private.publications from public,anon,authenticated,service_role;
alter table bito_portal_private.publication_versions enable row level security;
revoke all on bito_portal_private.publication_versions from public,anon,authenticated,service_role;
alter table bito_portal_private.publication_relation_grants enable row level security;
revoke all on bito_portal_private.publication_relation_grants from public,anon,authenticated,service_role;
alter table bito_portal_private.publication_account_grants enable row level security;
revoke all on bito_portal_private.publication_account_grants from public,anon,authenticated,service_role;
alter table bito_portal_private.exclusive_mandates enable row level security;
revoke all on bito_portal_private.exclusive_mandates from public,anon,authenticated,service_role;
alter table bito_portal_private.exclusive_release_pins enable row level security;
revoke all on bito_portal_private.exclusive_release_pins from public,anon,authenticated,service_role;
-- The FK preserves the exact permission reference. Same-object/party binding,
-- immutable release writes, mandate lifecycle and explicit authority review
-- must be enforced by subsequent reviewed runtime candidates. No grants yet.
