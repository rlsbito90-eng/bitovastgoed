-- All rows, roles and schema are fictitious; transaction rolled back by test.
\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' or to_regnamespace('bito_portal_private') is not null or to_regclass('public.biedingen') is not null then raise exception 'Disposable buyer fixture required';end if;end $$;
create schema buyer_v3_fixture;
create schema bito_portal_private;
create type public.buyer_ci_condition as enum('geen','ja','nader_te_bepalen','onbekend');
create type public.buyer_ci_offer as enum('indicatief','schriftelijk');
create table bito_portal_private.accounts(id uuid primary key,identity_issuer text,identity_subject text,status text,relatie_id uuid,contactpersoon_id uuid,fee boolean);
create table bito_portal_private.publications(id uuid primary key,object_id uuid,status text,released_revision integer);
create table public.object_pipeline(id uuid primary key default gen_random_uuid(),object_id uuid,relatie_id uuid,pipeline_fase text,interesse_niveau text,soft_deleted_at timestamptz,updated_at timestamptz default now(),unique(object_id,relatie_id));
create table public.biedingen(id uuid primary key default gen_random_uuid(),object_id uuid,relatie_id uuid,object_pipeline_id uuid,bedrag bigint,currency text,bieddatum date,geldig_tot date,status text,offer_type public.buyer_ci_offer,bod_karakter text,richting text,financieringsvoorbehoud public.buyer_ci_condition,dd_voorbehoud public.buyer_ci_condition,gewenste_levering date,kosten_type text,voorwaarden text,bron text,extra_voorwaarden jsonb check(extra_voorwaarden is null or jsonb_typeof(extra_voorwaarden)='array'));
create table bito_portal_private.bid_receipts(id uuid primary key default gen_random_uuid(),request_id uuid,publication_id uuid,revision integer,account_id uuid,relation_id uuid,contact_id uuid,bid_id uuid unique,submitted_payload jsonb,unique(account_id,request_id));
create table bito_portal_private.interest_events(publication_id uuid,revision integer,account_id uuid,relation_id uuid,contact_id uuid,candidate_id uuid,outcome text,kind text,bid_request_id uuid);
insert into bito_portal_private.accounts values
 ('10000000-0000-4000-8000-000000000001','https://abcdefghijklmnopqrst.supabase.co/auth/v1','buyer-a','goedgekeurd','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000002','https://abcdefghijklmnopqrst.supabase.co/auth/v1','buyer-b','goedgekeurd','20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002',false);
insert into bito_portal_private.publications values('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','gepubliceerd',1);
-- Representative gate fixture, NOT a substitute for real provider/current-terms integration.
create function bito_portal_private.versioned_agreement_status(iss text,sub text,p uuid,rev integer,kind text) returns text language sql stable set search_path='' as $$
 select case when a.fee then 'toegestaan' else 'fee_verplicht' end from bito_portal_private.accounts a cross join bito_portal_private.publications v where a.identity_issuer=iss and a.identity_subject=sub and a.status='goedgekeurd' and v.id=p and v.released_revision=rev and v.status='gepubliceerd' and kind='bod'
$$;
create function bito_portal_private.lock_commercial_candidate(p_object uuid,p_relation uuid) returns table(id uuid,phase text,deleted timestamptz) language sql volatile set search_path='' as $$
 select c.id,c.pipeline_fase,c.soft_deleted_at from public.object_pipeline c where c.object_id=p_object and c.relatie_id=p_relation for update of c
$$;
revoke all on all functions in schema bito_portal_private from public;
\ir buyer-bid-runtime-review.sql
create role buyer_v3_ci_executor nologin noinherit nobypassrls;
grant usage on schema bito_portal_private,public to buyer_v3_ci_executor;
grant select on bito_portal_private.accounts,bito_portal_private.publications,bito_portal_private.bid_receipts to buyer_v3_ci_executor;
grant insert on bito_portal_private.bid_receipts,bito_portal_private.interest_events to buyer_v3_ci_executor;
grant select(id,object_id,relatie_id,pipeline_fase,interesse_niveau,soft_deleted_at),insert(object_id,relatie_id,pipeline_fase,interesse_niveau),update(pipeline_fase,interesse_niveau,updated_at) on public.object_pipeline to buyer_v3_ci_executor;
grant insert(object_id,relatie_id,object_pipeline_id,bedrag,currency,bieddatum,geldig_tot,status,offer_type,bod_karakter,richting,financieringsvoorbehoud,dd_voorbehoud,gewenste_levering,kosten_type,voorwaarden,bron,extra_voorwaarden),select(id) on public.biedingen to buyer_v3_ci_executor;
grant execute on function bito_portal_private.runtime_bid_api(text,text,jsonb),bito_portal_private.versioned_agreement_status(text,text,uuid,integer,text),bito_portal_private.lock_commercial_candidate(uuid,uuid) to buyer_v3_ci_executor;
alter table public.biedingen enable row level security;
create policy buyer_fixture_insert on public.biedingen for insert to buyer_v3_ci_executor with check(status='ontvangen' and richting='van_koper' and currency='EUR');
create policy buyer_fixture_return on public.biedingen for select to buyer_v3_ci_executor using(true);
-- Caller must roll back.
