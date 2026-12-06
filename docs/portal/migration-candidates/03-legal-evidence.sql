-- REVIEW CANDIDATE 03 — private schema only; not a production migration.
-- No records, legal activation, runtime privileges or external storage configuration.
-- Extracted table definitions from reviewed rehearsal sources: terms-register.sql, agreement-template-storage.sql, agreement-document-release.sql, platform-document-activation.sql, onboarding-nda-evidence.sql, onboarding-nda-binding.sql, onboarding-reactivation.sql, onboarding-evidence-replacement.sql, contact-access-control.sql.
-- Runtime immutability, actor verification and exact version scope remain release gates.
create table bito_portal_private.terms_versions(
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('platform_nda','object_nda','buyer_fee')),
 object_id uuid references public.objecten(id),
 version_no integer not null check(version_no>0),
 terms text not null check(length(trim(terms)) between 1 and 12000),
 terms_hash text not null check(terms_hash=encode(sha256(convert_to(terms,'UTF8')),'hex')),
 valid_from timestamptz not null default now() check(isfinite(valid_from)),
 valid_until timestamptz check(valid_until is null or (isfinite(valid_until) and valid_until>valid_from)),
 issued_by uuid not null references auth.users(id),
 issued_at timestamptz not null default now(),
 check((kind='platform_nda')=(object_id is null)),
 unique nulls not distinct(kind,object_id,version_no),
 unique(id,terms_hash)
);

create table bito_portal_private.terms_version_withdrawals(
 version_id uuid primary key references bito_portal_private.terms_versions(id),
 withdrawn_at timestamptz not null default now(),
 withdrawn_by uuid not null references auth.users(id),
 reason text not null check(length(trim(reason)) between 1 and 500)
);

create table bito_portal_private.terms_release_pins(
 publication_id uuid not null, revision integer not null,
 platform_version uuid not null references bito_portal_private.terms_versions(id),
 object_nda_version uuid references bito_portal_private.terms_versions(id),
 buyer_fee_version uuid references bito_portal_private.terms_versions(id),
 fee_actions text[] not null,
 pinned_at timestamptz not null default now(),
 primary key(publication_id,revision),
 foreign key(publication_id,revision) references bito_portal_private.publication_versions(publication_id,revision),
 check(array_position(fee_actions,null) is null and fee_actions <@ array['introductie','bezichtiging','bod'] and cardinality(fee_actions)<=3),
 check((buyer_fee_version is null and cardinality(fee_actions)=0) or (buyer_fee_version is not null and 'bod'=any(fee_actions)))
);

create table bito_portal_private.terms_evidence(
 id uuid primary key default gen_random_uuid(),
 version_id uuid not null,
 terms_hash text not null,
 account_id uuid not null references bito_portal_private.accounts(id),
 relation_id uuid not null references public.relaties(id),
 contact_id uuid not null references public.relatie_contactpersonen(id),
 authority_attested boolean not null check(authority_attested),
 accepted_at timestamptz not null default now() check(isfinite(accepted_at)),
 valid_until timestamptz check(valid_until is null or (isfinite(valid_until) and valid_until>accepted_at)),
 foreign key(version_id,terms_hash) references bito_portal_private.terms_versions(id,terms_hash),
 party_snapshot text,
 contact_snapshot text,
 evidence_revision integer not null default 1 check(evidence_revision>0),
 replaces_evidence_id uuid unique references bito_portal_private.terms_evidence(id),
 receipt_publication_id uuid,
 receipt_publication_revision integer,
 receipt_title text,
 receipt_region text,
 receipt_fee_bp integer,
 constraint receipt_proposition_context_check check(
  (receipt_publication_id is null and receipt_publication_revision is null and receipt_title is null and receipt_region is null and receipt_fee_bp is null)
  or (receipt_publication_id is not null and receipt_publication_revision is not null and receipt_publication_revision>0
   and receipt_title is not null and length(trim(receipt_title)) between 1 and 160
   and receipt_region is not null and length(trim(receipt_region)) between 1 and 120
   and (receipt_fee_bp is null or receipt_fee_bp between 1 and 10000))
 ),
 constraint terms_evidence_scope_revision_unique unique(version_id,account_id,relation_id,contact_id,evidence_revision),
 constraint terms_evidence_revision_predecessor check((evidence_revision=1)=(replaces_evidence_id is null))
);

create table bito_portal_private.terms_evidence_withdrawals(
 evidence_id uuid primary key references bito_portal_private.terms_evidence(id),
 withdrawn_at timestamptz not null default now(),
 withdrawn_by uuid not null references auth.users(id),
 reason text not null check(length(trim(reason)) between 1 and 500)
);

create table bito_portal_private.agreement_template_drafts(
 template_key text primary key check(template_key~'^[a-z][a-z0-9_]{0,79}$'),
 kind text not null check(kind in ('platform_nda','object_nda_clause','buyer_fee','seller_mandate','terms_of_use','privacy_notice','intermediary_agreement')),
 language text not null check(language in ('nl','en')),
 title text not null check(length(trim(title)) between 1 and 200),
 body text not null check(length(body)<=12000),
 revision integer not null default 1 check(revision>0),
 edited_by uuid not null references auth.users(id),
 edited_at timestamptz not null default now()
);

create table bito_portal_private.agreement_template_reviews(
 id uuid primary key default gen_random_uuid(),
 template_key text not null references bito_portal_private.agreement_template_drafts(template_key),
 revision integer not null check(revision>0),
 kind text not null,
 language text not null,
 title text not null,
 body text not null,
 reviewer text not null check(length(trim(reviewer)) between 1 and 200),
 review_reference text not null check(length(trim(review_reference)) between 1 and 500),
 recorded_by uuid not null references auth.users(id),
 recorded_at timestamptz not null default now(),
 unique(template_key,revision)
);

create table bito_portal_private.agreement_template_versions(
 id uuid primary key default gen_random_uuid(),
 template_key text not null references bito_portal_private.agreement_template_drafts(template_key),
 version_no integer not null check(version_no>0),
 review_id uuid not null unique references bito_portal_private.agreement_template_reviews(id),
 draft_revision integer not null check(draft_revision>0),
 kind text not null,
 language text not null,
 title text not null,
 body text not null check(length(trim(body)) between 1 and 12000),
 body_hash text not null check(body_hash=encode(sha256(convert_to(body,'UTF8')),'hex')),
 approved_by uuid not null references auth.users(id),
 approved_at timestamptz not null default now(),
 unique(template_key,version_no),unique(template_key,draft_revision)
);

create table bito_portal_private.agreement_document_releases(
 id uuid primary key default gen_random_uuid(),
 template_key text not null references bito_portal_private.agreement_template_drafts(template_key),
 official_version integer not null check(official_version>0),
 snapshot_id uuid not null unique references bito_portal_private.agreement_template_versions(id),
 released_by uuid not null references auth.users(id),
 released_at timestamptz not null default now(),
 unique(template_key,official_version)
);

create table bito_portal_private.platform_document_activations(
 release_id uuid primary key references bito_portal_private.agreement_document_releases(id),
 terms_id uuid not null unique references bito_portal_private.terms_versions(id),
 activated_by uuid not null references auth.users(id),
 activated_at timestamptz not null default now()
);

create table bito_portal_private.onboarding_nda_evidence(
 id uuid primary key default gen_random_uuid(),
 account_id uuid not null references bito_portal_private.accounts(id),
 account_revision integer not null check(account_revision>=0),
 version_id uuid not null,
 terms_hash text not null,
 party jsonb not null check(jsonb_typeof(party)='object'),
 authority_attested boolean not null check(authority_attested),
 accepted_at timestamptz not null default now(),
 foreign key(version_id,terms_hash) references bito_portal_private.terms_versions(id,terms_hash),
 unique(account_id,account_revision,version_id)
);

create table bito_portal_private.onboarding_nda_bindings(
 registration_id uuid primary key references bito_portal_private.onboarding_nda_evidence(id),
 evidence_id uuid not null unique references bito_portal_private.terms_evidence(id),
 account_id uuid not null references bito_portal_private.accounts(id),
 approved_revision integer not null,
 relation_id uuid not null references public.relaties(id),
 contact_id uuid not null references public.relatie_contactpersonen(id),
 verified_party jsonb not null,
 review_reference text not null check(length(trim(review_reference)) between 1 and 500),
 reviewed_by uuid not null references auth.users(id),
 reviewed_at timestamptz not null default now(),
 unique(account_id,approved_revision)
);

create table bito_portal_private.onboarding_reactivations(
 id uuid primary key default gen_random_uuid(),
 account_id uuid not null references bito_portal_private.accounts(id),
 registration_id uuid not null references bito_portal_private.onboarding_nda_bindings(registration_id),
 evidence_id uuid not null references bito_portal_private.terms_evidence(id),
 old_revision integer not null check(old_revision>=0),
 new_revision integer not null check(new_revision=old_revision+1),
 reviewed_by uuid not null references auth.users(id),
 reviewed_at timestamptz not null default now(),
 review_reference text not null check(length(trim(review_reference)) between 1 and 500),
 unique(account_id,new_revision)
);

create table bito_portal_private.onboarding_evidence_replacements(
 old_evidence_id uuid primary key references bito_portal_private.terms_evidence(id),
 new_evidence_id uuid not null unique references bito_portal_private.terms_evidence(id),
 registration_id uuid not null unique references bito_portal_private.onboarding_nda_evidence(id),
 account_id uuid not null references bito_portal_private.accounts(id),
 reviewed_by uuid not null references auth.users(id),
 reviewed_at timestamptz not null default now(),
 review_reference text not null check(length(trim(review_reference)) between 1 and 500)
);

create table bito_portal_private.contact_access_events(
 relation_id uuid not null,contact_id uuid not null,revision integer not null check(revision>0),
 blocked boolean not null,actor_id uuid not null,reason text not null check(length(btrim(reason)) between 1 and 500),
 created_at timestamptz not null default now(),primary key(relation_id,contact_id,revision)
);

alter table bito_portal_private.access_events drop constraint access_events_event_type_check;
alter table bito_portal_private.access_events add constraint access_events_event_type_check check(event_type in ('aanvraag','goedgekeurd','afgewezen','opgeschort','ingetrokken','koppeling_gewijzigd','herbeoordelen','registratie_correctie','heractiveerd'));

alter table bito_portal_private.terms_versions enable row level security;
revoke all on bito_portal_private.terms_versions from public,anon,authenticated,service_role;
alter table bito_portal_private.terms_version_withdrawals enable row level security;
revoke all on bito_portal_private.terms_version_withdrawals from public,anon,authenticated,service_role;
alter table bito_portal_private.terms_release_pins enable row level security;
revoke all on bito_portal_private.terms_release_pins from public,anon,authenticated,service_role;
alter table bito_portal_private.terms_evidence enable row level security;
revoke all on bito_portal_private.terms_evidence from public,anon,authenticated,service_role;
alter table bito_portal_private.terms_evidence_withdrawals enable row level security;
revoke all on bito_portal_private.terms_evidence_withdrawals from public,anon,authenticated,service_role;
alter table bito_portal_private.agreement_template_drafts enable row level security;
revoke all on bito_portal_private.agreement_template_drafts from public,anon,authenticated,service_role;
alter table bito_portal_private.agreement_template_reviews enable row level security;
revoke all on bito_portal_private.agreement_template_reviews from public,anon,authenticated,service_role;
alter table bito_portal_private.agreement_template_versions enable row level security;
revoke all on bito_portal_private.agreement_template_versions from public,anon,authenticated,service_role;
alter table bito_portal_private.agreement_document_releases enable row level security;
revoke all on bito_portal_private.agreement_document_releases from public,anon,authenticated,service_role;
alter table bito_portal_private.platform_document_activations enable row level security;
revoke all on bito_portal_private.platform_document_activations from public,anon,authenticated,service_role;
alter table bito_portal_private.onboarding_nda_evidence enable row level security;
revoke all on bito_portal_private.onboarding_nda_evidence from public,anon,authenticated,service_role;
alter table bito_portal_private.onboarding_nda_bindings enable row level security;
revoke all on bito_portal_private.onboarding_nda_bindings from public,anon,authenticated,service_role;
alter table bito_portal_private.onboarding_reactivations enable row level security;
revoke all on bito_portal_private.onboarding_reactivations from public,anon,authenticated,service_role;
alter table bito_portal_private.onboarding_evidence_replacements enable row level security;
revoke all on bito_portal_private.onboarding_evidence_replacements from public,anon,authenticated,service_role;
alter table bito_portal_private.contact_access_events enable row level security;
revoke all on bito_portal_private.contact_access_events from public,anon,authenticated,service_role;
