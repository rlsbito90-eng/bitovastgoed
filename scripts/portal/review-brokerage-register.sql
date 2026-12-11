-- DISPOSABLE REVIEW ONLY. No runtime grants or production execution.
do $guard$ begin
 if current_database()<>'portal_ci' or current_user<>'postgres' or session_user<>'postgres'
 or not exists(select 1 from pg_roles where rolname=current_user and rolsuper)
 then raise exception 'Wrong disposable commercial register target'; end if;
end $guard$;
create table bito_portal_private.brokerage_streams(
 id uuid primary key default gen_random_uuid(),
 object_id uuid not null references public.objecten(id),
 payer_id uuid not null references public.relaties(id),
 payer_side text not null check(payer_side in ('koper','verkoper')),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 unique(object_id,payer_id,payer_side)
);
create table bito_portal_private.brokerage_revisions(
 stream_id uuid not null references bito_portal_private.brokerage_streams(id),
 revision integer not null check(revision between 1 and 2147483646),
 status text not null check(status in ('concept','voorgesteld','akkoord_gecontroleerd','ingetrokken')),
 basis_kind text not null check(basis_kind in ('vraagprijs','bod','overeengekomen_koopsom','vast_bedrag','maatwerk')),
 basis_cents bigint check(basis_cents between 1 and 100000000000000),
 basis_description text not null check(length(trim(basis_description)) between 1 and 1000),
 rate_bp integer check(rate_bp between 1 and 10000),
 fixed_cents bigint check(fixed_cents between 1 and 100000000000000),
 gross_cents bigint generated always as (case when rate_bp is not null then round(basis_cents::numeric*rate_bp/10000)::bigint else fixed_cents end) stored,
 bito_share_bp integer not null check(bito_share_bp between 0 and 10000),
 partner_allocations jsonb not null default '[]'::jsonb check(jsonb_typeof(partner_allocations)='array' and jsonb_array_length(partner_allocations)<=20),
 bid_id uuid references public.biedingen(id),
 deal_id uuid references public.deals(id),
 exact_terms text check(length(trim(exact_terms)) between 1 and 12000),
 evidence_reference text check(length(trim(evidence_reference)) between 1 and 500),
 change_reason text not null check(length(trim(change_reason)) between 1 and 1000),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 primary key(stream_id,revision),
 check((rate_bp is not null and basis_cents is not null and fixed_cents is null and basis_kind<>'vast_bedrag') or (rate_bp is null and fixed_cents is not null and basis_cents is null and basis_kind='vast_bedrag')),
 check(basis_kind<>'bod' or bid_id is not null),
 check(status<>'akkoord_gecontroleerd' or (exact_terms is not null and evidence_reference is not null and basis_kind<>'vraagprijs')),
 check(status<>'concept' or evidence_reference is null)
);
-- Serialize revisions per stream. No direct writes granted to any app role.
create function bito_portal_private.check_brokerage_revision() returns trigger
 language plpgsql set search_path=pg_catalog as $fn$
declare s bito_portal_private.brokerage_streams%rowtype;
 prior bito_portal_private.brokerage_revisions%rowtype;
 item jsonb; partner uuid; seen uuid[]:=array[]::uuid[]; total integer:=new.bito_share_bp; share integer;
begin
 -- Transaction advisory lock serializes revisions without granting UPDATE on history.
 perform pg_advisory_xact_lock(hashtextextended(new.stream_id::text, 78219));
 select * into strict s from bito_portal_private.brokerage_streams where id=new.stream_id;
 if not exists(select 1 from public.objecten where id=s.object_id and soft_deleted_at is null and not is_archived)
 or not exists(select 1 from public.relaties where id=s.payer_id and soft_deleted_at is null)
 then raise exception 'Inactive object or payer' using errcode='23514';end if;
 select * into prior from bito_portal_private.brokerage_revisions where stream_id=s.id order by revision desc limit 1;
 if new.revision<>coalesce(prior.revision,0)+1 or (prior.revision is null and new.status<>'concept')
 or (prior.status='ingetrokken') or (prior.status='akkoord_gecontroleerd' and new.status not in ('concept','ingetrokken'))
 or (new.status='akkoord_gecontroleerd' and prior.status is distinct from 'voorgesteld')
 then raise exception 'Invalid revision transition' using errcode='23514';end if;
 -- A checked agreement must match the proposal byte-for-byte, not a silently changed offer.
 if new.status='akkoord_gecontroleerd' and
 (new.basis_kind,new.basis_cents,new.basis_description,new.rate_bp,new.fixed_cents,new.bito_share_bp,new.partner_allocations,new.bid_id,new.deal_id,new.exact_terms)
 is distinct from
 (prior.basis_kind,prior.basis_cents,prior.basis_description,prior.rate_bp,prior.fixed_cents,prior.bito_share_bp,prior.partner_allocations,prior.bid_id,prior.deal_id,prior.exact_terms)
 then raise exception 'Agreement differs from proposal' using errcode='23514';end if;
 if new.bid_id is not null and not exists(select 1 from public.biedingen b where b.id=new.bid_id and b.object_id=s.object_id and b.currency='EUR' and (s.payer_side<>'koper' or b.relatie_id=s.payer_id) and (new.deal_id is null or b.deal_id=new.deal_id) and (new.basis_kind<>'bod' or b.bedrag::numeric*100=new.basis_cents))
 then raise exception 'Wrong bid scope or basis' using errcode='23514';end if;
 if new.deal_id is not null and not exists(select 1 from public.deals d where d.id=new.deal_id and d.object_id=s.object_id and d.soft_deleted_at is null and not d.is_archived and (s.payer_side<>'koper' or d.relatie_id=s.payer_id))
 then raise exception 'Wrong deal scope' using errcode='23514';end if;
 for item in select value from jsonb_array_elements(new.partner_allocations) loop
  if jsonb_typeof(item)<>'object' or (select count(*) from jsonb_object_keys(item))<>2 or not(item ?& array['relationId','shareBp'])
  or jsonb_typeof(item->'relationId') is distinct from 'string' or jsonb_typeof(item->'shareBp') is distinct from 'number'
  or item->>'relationId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or item->>'shareBp' !~ '^[0-9]{1,5}$'
  then raise exception 'Invalid partner allocation' using errcode='23514';end if;
  partner:=(item->>'relationId')::uuid;share:=(item->>'shareBp')::integer;
  if partner=any(seen) or share not between 1 and 10000 or not exists(select 1 from public.relaties where id=partner and soft_deleted_at is null)
  then raise exception 'Duplicate or inactive partner' using errcode='23514';end if;
  seen:=array_append(seen,partner);total:=total+share;
 end loop;
 if total<>10000 then raise exception 'Shares must total 100 percent' using errcode='23514';end if;
 return new;
end $fn$;
create function bito_portal_private.reject_brokerage_mutation() returns trigger
 language plpgsql set search_path=pg_catalog as $fn$
begin raise exception 'Append-only brokerage register' using errcode='55000';end $fn$;
create trigger brokerage_revision_scope before insert on bito_portal_private.brokerage_revisions for each row execute function bito_portal_private.check_brokerage_revision();
create trigger brokerage_stream_immutable before update or delete on bito_portal_private.brokerage_streams for each row execute function bito_portal_private.reject_brokerage_mutation();
create trigger brokerage_revision_immutable before update or delete on bito_portal_private.brokerage_revisions for each row execute function bito_portal_private.reject_brokerage_mutation();
alter table bito_portal_private.brokerage_streams enable row level security;
alter table bito_portal_private.brokerage_streams force row level security;
alter table bito_portal_private.brokerage_revisions enable row level security;
alter table bito_portal_private.brokerage_revisions force row level security;
revoke all on bito_portal_private.brokerage_streams,bito_portal_private.brokerage_revisions from public,anon,authenticated,service_role;
revoke all on function bito_portal_private.check_brokerage_revision(),bito_portal_private.reject_brokerage_mutation() from public,anon,authenticated,service_role;
