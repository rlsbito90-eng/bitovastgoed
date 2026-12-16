-- Closed candidate only. No runtime grant, no API route, no production migration.
begin;
create schema bito_cockpit_candidate;
revoke all on schema bito_cockpit_candidate from public, anon, authenticated;
create function bito_cockpit_candidate.financial_metrics(p_year integer)
returns jsonb
language sql stable security invoker
set search_path = pg_catalog
as $$
with active as (
  select id,parent_object_id,vraagprijs::numeric as price
  from public.objecten
  where soft_deleted_at is null and is_archived = false
), roots as (
  select a.* from active a
  where not exists (select 1 from active p where p.id=a.parent_object_id)
), entries as (
  select r.id,
    case when r.price>0 then r.price
         when count(c.id) filter(where c.price>0)>0 then sum(c.price) filter(where c.price>0)
         else 0::numeric end as amount,
    case when r.price>0 then 0
         when count(c.id) filter(where c.price>0)=0 then 1
         else count(c.id) filter(where c.price is null or c.price<=0) end as unknown_count
  from roots r left join active c on c.parent_object_id=r.id
  group by r.id,r.price
), volume as (
 select coalesce(sum(amount),0) as amount,coalesce(sum(unknown_count),0) as unknown_count from entries
), fee_rows as (
 select f.object_id, f.pipeline_fee::numeric as forecast,
        f.realized_fee::numeric as realized,f.realized_at
 from public.object_fee_reporting f
 -- Keep archived, authorized objects for realized fees. The existing invoker view
 -- remains the economic source, and the join retains the object RLS boundary.
 join public.objecten o on o.id=f.object_id and o.soft_deleted_at is null
), fees as (
 select coalesce(sum(greatest(coalesce(forecast,0),0)),0) as forecast,
        coalesce(sum(greatest(coalesce(realized,0),0)) filter(
          where extract(year from realized_at at time zone 'Europe/Amsterdam')=p_year),0) as realized
 from fee_rows
), monthly as (
 select m,coalesce(sum(greatest(coalesce(f.realized,0),0)),0) as amount
 from generate_series(1,12) m left join fee_rows f on
 extract(year from f.realized_at at time zone 'Europe/Amsterdam')=p_year and
 extract(month from f.realized_at at time zone 'Europe/Amsterdam')=m
 group by m
)
select case when coalesce(public.is_intern_gebruiker(auth.uid()),false) and p_year between 2000 and 2200 then
 jsonb_build_object(
   'activeOfferCents',round(volume.amount*100)::bigint,
   'unpricedEntries',volume.unknown_count,
   'activeObjects',(select count(*) from active),
   'expectedFeeCents',round(fees.forecast*100)::bigint,
   'realizedFeeCents',round(fees.realized*100)::bigint,
   'realizedYear',p_year,
   'realizedMonthlyCents',(select jsonb_agg(round(amount*100)::bigint order by m) from monthly)
 ) else null end
from volume cross join fees
$$;
revoke all on function bito_cockpit_candidate.financial_metrics(integer) from public,anon,authenticated;
commit;
