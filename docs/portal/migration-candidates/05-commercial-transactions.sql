-- REVIEW CANDIDATE 05 — private schema only; not a production migration.
-- No public CRM DDL, records, login roles, grants to runtime workers or service
-- connections. Runtime and actual public CRM compatibility require review.
-- Source definitions: interest-pipeline.sql, interest-followup.sql, bid-runtime.sql, activities.sql, mandate-invites.sql, mandate-renewal-proposals.sql, onboarding-corrections.sql.
create table bito_portal_private.interest_events(
 id uuid primary key default gen_random_uuid(),
 publication_id uuid not null,revision integer not null,
 account_id uuid not null references bito_portal_private.accounts(id),relation_id uuid not null references public.relaties(id),contact_id uuid not null references public.relatie_contactpersonen(id),
 candidate_id uuid not null references public.object_pipeline(id),
 kind text not null default 'interesse' check(kind in ('interesse','bezichtiging','bod')),
 viewing_moments jsonb not null default '[]'::jsonb check(jsonb_typeof(viewing_moments)='array' and ((kind in ('interesse','bod') and jsonb_array_length(viewing_moments)=0) or (kind='bezichtiging' and jsonb_array_length(viewing_moments) between 1 and 5))),
 viewing_note text check(viewing_note is null or (kind='bezichtiging' and length(viewing_note)<=300)),
 outcome text not null check(outcome in ('toegevoegd','fase_bijgewerkt','bestaand','herbeoordelen')),
 received_at timestamptz not null default now(),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision),
 bid_request_id uuid unique,
 check((kind='bod')=(bid_request_id is not null))
);

create unique index interest_event_once on bito_portal_private.interest_events(publication_id,revision,account_id,relation_id,contact_id,kind) where kind<>'bod';

create table bito_portal_private.interest_followups(
 event_id uuid primary key references bito_portal_private.interest_events(id) on delete cascade,
 task_id uuid references public.taken(id) on delete set null,
 created_at timestamptz not null default now(),
 assigned_at timestamptz,
 check(task_id is null or assigned_at is not null)
);

create table bito_portal_private.bid_receipts(
 id uuid primary key default gen_random_uuid(),request_id uuid not null,
 publication_id uuid not null,revision integer not null,account_id uuid not null references bito_portal_private.accounts(id),relation_id uuid not null,contact_id uuid not null,
 bid_id uuid not null unique,submitted_payload jsonb not null check(jsonb_typeof(submitted_payload)='object'),received_at timestamptz not null default now(),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision),
 unique(account_id,request_id)
);

create table bito_portal_private.activity_progress(
 event_id uuid not null references bito_portal_private.interest_events(id) on delete restrict,
 version integer not null check(version>0),status text not null check(status in ('ontvangen','in_behandeling','contact_volgt','afgesloten')),
 actor_id uuid not null references auth.users(id),shared_at timestamptz not null default now(),
 primary key(event_id,version)
);

create index activity_events_scope_idx on bito_portal_private.interest_events(account_id,relation_id,contact_id,received_at desc,id desc);

create table bito_portal_private.mandate_invites(
 id uuid primary key default gen_random_uuid(),object_id uuid not null references public.objecten(id),party_id uuid not null references public.relaties(id),contact_id uuid not null references public.relatie_contactpersonen(id),recipient_email text not null,
 expected_mandate uuid references bito_portal_private.exclusive_mandates(id),token_hash text not null unique check(token_hash ~ '^[0-9a-f]{64}$'),snapshot jsonb not null,terms_hash text not null check(terms_hash ~ '^[0-9a-f]{64}$'),
 created_by uuid not null references auth.users(id),created_at timestamptz not null default now(),expires_at timestamptz not null,accepted_at timestamptz,signer_name text,
 revoked_at timestamptz,revoked_by uuid references auth.users(id),mandate_id uuid unique references bito_portal_private.exclusive_mandates(id),reviewed_by uuid references auth.users(id),reviewed_at timestamptz,
 check((accepted_at is null)=(signer_name is null)),check((revoked_at is null)=(revoked_by is null)),check((mandate_id is null)=(reviewed_by is null) and (mandate_id is null)=(reviewed_at is null))
);

create table bito_portal_private.mandate_renewal_proposals(
 id uuid primary key default gen_random_uuid(),
 predecessor_id uuid not null references bito_portal_private.exclusive_mandates(id),
 object_id uuid not null references public.objecten(id),
 party_id uuid not null references public.relaties(id),
 contact_id uuid not null references public.relatie_contactpersonen(id),
 recipient_email text not null,
 snapshot jsonb not null, snapshot_hash text not null check(snapshot_hash ~ '^[0-9a-f]{64}$'),
 starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 expires_at timestamptz not null check(expires_at<=starts_at),
 created_by uuid not null references auth.users(id),created_at timestamptz not null default now(),
 accepted_at timestamptz, reviewed_at timestamptz, reviewed_by uuid references auth.users(id), evidence_ref text, evidence_channel text,
 activated_at timestamptz, activated_mandate_id uuid unique references bito_portal_private.exclusive_mandates(id),
 check(expires_at>created_at),
 check((accepted_at is null and reviewed_at is null and reviewed_by is null and evidence_ref is null and evidence_channel is null) or (accepted_at>=created_at and accepted_at<=expires_at and reviewed_at>=accepted_at and reviewed_by is not null and length(trim(evidence_ref)) between 1 and 500 and evidence_channel in ('email','whatsapp','overeenkomst'))),
 check((activated_at is null and activated_mandate_id is null) or (activated_at is not null and activated_mandate_id is not null and reviewed_at is not null and activated_at>=reviewed_at and activated_at>=starts_at))
);

create table bito_portal_private.onboarding_corrections(
 id uuid primary key default gen_random_uuid(),
 account_id uuid not null references bito_portal_private.accounts(id),
 registration_id uuid not null unique references bito_portal_private.onboarding_nda_evidence(id),
 old_revision integer not null check(old_revision>=0),
 new_revision integer not null check(new_revision=old_revision+1),
 reason text not null check(reason in ('partijgegevens','vertegenwoordiger','bevoegdheid','overig')),
 reference text not null check(length(trim(reference)) between 1 and 500),
 requested_by uuid not null references auth.users(id),
 requested_at timestamptz not null default now(),
 unique(account_id,new_revision)
);

alter table bito_portal_private.interest_events enable row level security;
revoke all on bito_portal_private.interest_events from public,anon,authenticated,service_role;
alter table bito_portal_private.interest_followups enable row level security;
revoke all on bito_portal_private.interest_followups from public,anon,authenticated,service_role;
alter table bito_portal_private.bid_receipts enable row level security;
revoke all on bito_portal_private.bid_receipts from public,anon,authenticated,service_role;
alter table bito_portal_private.activity_progress enable row level security;
revoke all on bito_portal_private.activity_progress from public,anon,authenticated,service_role;
alter table bito_portal_private.mandate_invites enable row level security;
revoke all on bito_portal_private.mandate_invites from public,anon,authenticated,service_role;
alter table bito_portal_private.mandate_renewal_proposals enable row level security;
revoke all on bito_portal_private.mandate_renewal_proposals from public,anon,authenticated,service_role;
alter table bito_portal_private.onboarding_corrections enable row level security;
revoke all on bito_portal_private.onboarding_corrections from public,anon,authenticated,service_role;
