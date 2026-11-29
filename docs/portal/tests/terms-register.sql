\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Isolated register foundation. No runtime gate is replaced by this file.
-- Only trusted future transactional commands may issue versions and proofs.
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
-- Revocation is a separate append-only event; original conditions remain intact.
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
 unique(version_id,account_id,relation_id,contact_id)
);
create table bito_portal_private.terms_evidence_withdrawals(
 evidence_id uuid primary key references bito_portal_private.terms_evidence(id),
 withdrawn_at timestamptz not null default now(),
 withdrawn_by uuid not null references auth.users(id),
 reason text not null check(length(trim(reason)) between 1 and 500)
);
-- Check pin scope in the database, not in browser-supplied metadata.
create function bito_portal_private.check_terms_release_pin()
returns trigger language plpgsql set search_path='' as $terms_pin$
declare obj uuid;
begin
 select object_id into strict obj from bito_portal_private.publications where id=new.publication_id;
 if not exists(select 1 from bito_portal_private.terms_versions where id=new.platform_version and kind='platform_nda' and object_id is null)
 or (new.object_nda_version is not null and not exists(select 1 from bito_portal_private.terms_versions where id=new.object_nda_version and kind='object_nda' and object_id=obj))
 or (new.buyer_fee_version is not null and not exists(select 1 from bito_portal_private.terms_versions where id=new.buyer_fee_version and kind='buyer_fee' and object_id=obj))
 or cardinality(new.fee_actions)<>(select count(distinct x) from unnest(new.fee_actions) x)
 then raise exception 'invalid_terms_pin';end if;
 return new;
end $terms_pin$;
revoke all on function bito_portal_private.check_terms_release_pin() from public,anon,authenticated,service_role;
create trigger validate_terms_release_pin before insert on bito_portal_private.terms_release_pins for each row execute function bito_portal_private.check_terms_release_pin();
-- No grants to existing runtime roles. RLS has no permissive policies.
-- Scope, identity, current authorization, version validity, legal review,
-- serialization and audit must be checked by future trusted commands.
do $$
declare t text;
begin
 foreach t in array array['terms_versions','terms_version_withdrawals','terms_release_pins','terms_evidence','terms_evidence_withdrawals'] loop
  execute format('alter table bito_portal_private.%I enable row level security',t);
  execute format('revoke all on bito_portal_private.%I from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_agreement_user,portal_ci_internal_publication,portal_ci_agreement_executor',t);
 end loop;
end $$;
commit;
