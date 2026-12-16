\set ON_ERROR_STOP on
do $$ begin
 if current_database() <> 'cockpit_financial_ci' or to_regclass('public.objecten') is not null then
  raise exception 'Wrong database or nonempty fixture database';
 end if;
end $$;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to authenticated,anon;
grant usage on schema public to authenticated,anon;
create function public.is_intern_gebruiker(u uuid) returns boolean language sql stable as $$
 select u in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002')
$$;
create table public.objecten(id uuid primary key,parent_object_id uuid,vraagprijs numeric,is_archived boolean not null,soft_deleted_at timestamptz,visible_to uuid);
insert into public.objecten values
 ('10000000-0000-4000-8000-000000000001',null,1000000,false,null,null),
 ('10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001',500000,false,null,null),
 ('10000000-0000-4000-8000-000000000003',null,null,false,null,null),
 ('10000000-0000-4000-8000-000000000004',null,900000,true,null,null),
 ('10000000-0000-4000-8000-000000000005',null,999999,false,null,'00000000-0000-4000-8000-000000000002'),
 ('10000000-0000-4000-8000-000000000006',null,999999,false,now(),null);
alter table public.objecten enable row level security;
grant select on public.objecten to authenticated;
create policy mock_objects on public.objecten for select to authenticated using(public.is_intern_gebruiker(auth.uid()) and (visible_to is null or visible_to=auth.uid()));
-- Stand-in for existing canonical fee view: view mechanics and source boundaries,
-- not the production economic view definition or real role policies.
create table public.mock_fees(object_id uuid,pipeline_fee numeric,realized_fee numeric,realized_at timestamptz);
insert into public.mock_fees values
 ('10000000-0000-4000-8000-000000000001',20000,0,null),
 ('10000000-0000-4000-8000-000000000004',0,10000,'2025-12-31T23:30:00Z'),
 ('10000000-0000-4000-8000-000000000005',99999,0,null),
 ('10000000-0000-4000-8000-000000000006',99999,0,null);
alter table public.mock_fees enable row level security;
grant select on public.mock_fees to authenticated;
create policy mock_fee_visibility on public.mock_fees for select to authenticated using(exists(select 1 from public.objecten o where o.id=object_id));
create view public.object_fee_reporting with(security_invoker=true) as select * from public.mock_fees;
grant select on public.object_fee_reporting to authenticated;
\ir ../../docs/dashboard-cockpit-financial-closed.sql
do $$ begin
 if has_schema_privilege('authenticated','bito_cockpit_candidate','usage') or has_function_privilege('authenticated','bito_cockpit_candidate.financial_metrics(integer)','execute') or has_function_privilege('anon','bito_cockpit_candidate.financial_metrics(integer)','execute') then
 raise exception 'Candidate not closed';end if;
end $$;
begin;
-- Temporary fixture-only permissions, rolled back at end.
grant usage on schema bito_cockpit_candidate to authenticated;
grant execute on function bito_cockpit_candidate.financial_metrics(integer) to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ declare j jsonb;begin
 j:=bito_cockpit_candidate.financial_metrics(2026);
 if j is null or (j->>'activeOfferCents')::bigint<>100000000 or (j->>'activeObjects')::int<>3 or (j->>'unpricedEntries')::int<>1
 or (j->>'expectedFeeCents')::bigint<>2000000 or (j->>'realizedFeeCents')::bigint<>1000000
 or (j->'realizedMonthlyCents'->>0)::bigint<>1000000 or jsonb_array_length(j->'realizedMonthlyCents')<>12 then raise exception 'Unexpected financial projection %',j;end if;
 if bito_cockpit_candidate.financial_metrics(1999) is not null then raise exception 'Invalid year';end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ declare j jsonb;begin
 j:=bito_cockpit_candidate.financial_metrics(2026);
 if (j->>'activeOfferCents')::bigint<>199999900 or (j->>'activeObjects')::int<>4 or (j->>'expectedFeeCents')::bigint<>11999900 then raise exception 'B visibility mismatch %',j;end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ begin if bito_cockpit_candidate.financial_metrics(2026) is not null then raise exception 'External user accepted';end if;end $$;
reset role;
rollback;
do $$ begin if has_function_privilege('authenticated','bito_cockpit_candidate.financial_metrics(integer)','execute') then raise exception 'Temporary grant retained';end if;end $$;
\echo PASS closed financial projection, portfolio deduplication, archived realization, Amsterdam year, RLS visibility and rollback
