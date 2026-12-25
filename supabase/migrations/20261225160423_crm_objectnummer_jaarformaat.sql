-- Convert legacy CRM object numbers to annual, permanent OBJ-YYYY-NNN numbers.
-- Historical re-registrations, if any, must have been completed before this
-- migration. Their date is the documented first dossier date.
begin;
lock table public.objecten in access exclusive mode;

-- Fail closed rather than converting unexpected or already converted data.
do $$
begin
  if exists (select 1 from public.objecten where crm_objectnummer !~ '^OBJ-[0-9]{6,}$') then
    raise exception 'Unexpected legacy object number format; migration not applied';
  end if;
end $$;

create schema bito_objectnummer_private;
revoke all on schema bito_objectnummer_private from public, anon, authenticated;

create table bito_objectnummer_private.jaartellers (
  jaar integer primary key check (jaar between 1000 and 9999),
  laatst_uitgegeven bigint not null check (laatst_uitgegeven > 0)
);

-- Preserve every old number (including the excluded/deleted records).
-- No FK is intentional: the audit mapping survives permanent deletion.
create table bito_objectnummer_private.conversie (
  object_id uuid primary key,
  oud_nummer text not null unique,
  nieuw_nummer text unique,
  uitgesloten boolean not null,
  geconverteerd_op timestamptz not null default now(),
  check (uitgesloten = (nieuw_nummer is null))
);
alter table bito_objectnummer_private.jaartellers enable row level security;
alter table bito_objectnummer_private.conversie enable row level security;
revoke all on all tables in schema bito_objectnummer_private from public, anon, authenticated;

-- Atomic annual allocator. The counter remains even when an object is
-- archived, sold or permanently deleted.
create function bito_objectnummer_private.allocate(p_jaar integer)
returns text
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_nummer bigint;
begin
  insert into bito_objectnummer_private.jaartellers as t (jaar, laatst_uitgegeven)
  values (p_jaar, 1)
  on conflict (jaar) do update set laatst_uitgegeven = t.laatst_uitgegeven + 1
  returning laatst_uitgegeven into v_nummer;
  return 'OBJ-' || p_jaar::text || '-' || lpad(v_nummer::text, greatest(3, length(v_nummer::text)), '0');
end;
$$;
revoke all on function bito_objectnummer_private.allocate(integer) from public, anon, authenticated, service_role;

-- Replace the existing default generator, preserving its existing contract.
create or replace function public.next_crm_objectnummer()
returns text
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  select bito_objectnummer_private.allocate(extract(year from clock_timestamp() at time zone 'Europe/Amsterdam')::integer);
$$;
revoke execute on function public.next_crm_objectnummer() from public, anon;
grant execute on function public.next_crm_objectnummer() to authenticated, service_role;

-- Keep the chronological date order and the original legacy number as the
-- stable tie-breaker within each calendar date.
with ranked as (
  select id, crm_objectnummer,
    extract(year from created_at at time zone 'Europe/Amsterdam')::integer as jaar,
    row_number() over (
      partition by extract(year from created_at at time zone 'Europe/Amsterdam')::integer
      order by (created_at at time zone 'Europe/Amsterdam')::date, substring(crm_objectnummer from 5)::bigint, id
    ) as volgnummer
  from public.objecten where soft_deleted_at is null
)
insert into bito_objectnummer_private.conversie (object_id, oud_nummer, nieuw_nummer, uitgesloten)
select id, crm_objectnummer, 'OBJ-' || jaar::text || '-' || lpad(volgnummer::text, greatest(3, length(volgnummer::text)), '0'), false
from ranked;

insert into bito_objectnummer_private.conversie (object_id, oud_nummer, nieuw_nummer, uitgesloten)
select id, crm_objectnummer, null, true from public.objecten where soft_deleted_at is not null;

-- Verify all non-number data remained byte-for-byte identical during backfill.
create temporary table objectnummer_before on commit drop as
select id, md5((to_jsonb(o)-'crm_objectnummer')::text) as content_hash from public.objecten o;

alter table public.objecten drop constraint objecten_crm_objectnummer_format_check;
alter table public.objecten disable trigger objecten_crm_objectnummer_immutable;
alter table public.objecten disable trigger trg_objecten_updated;

update public.objecten as o
set crm_objectnummer = c.nieuw_nummer
from bito_objectnummer_private.conversie as c
where c.object_id=o.id and c.nieuw_nummer is not null;

alter table public.objecten enable trigger trg_objecten_updated;
alter table public.objecten enable trigger objecten_crm_objectnummer_immutable;

-- The legacy format may remain only on previously deleted records. If
-- explicitly undeleted later, such a record receives an unused annual number.
alter table public.objecten add constraint objecten_crm_objectnummer_format_check
check (
  crm_objectnummer ~ '^OBJ-[0-9]{4}-(00[1-9]|0[1-9][0-9]|[1-9][0-9]{2,})$'
  or (soft_deleted_at is not null and crm_objectnummer ~ '^OBJ-[0-9]{6,}$')
);

insert into bito_objectnummer_private.jaartellers (jaar, laatst_uitgegeven)
select split_part(crm_objectnummer, '-', 2)::integer, max(split_part(crm_objectnummer, '-', 3)::bigint)
from public.objecten
where crm_objectnummer ~ '^OBJ-[0-9]{4}-[0-9]{3,}$'
group by 1
on conflict (jaar) do update set laatst_uitgegeven = greatest(
  bito_objectnummer_private.jaartellers.laatst_uitgegeven, excluded.laatst_uitgegeven
);

-- Annual numbers remain immutable, including on ordinary archive/reactivate
-- and soft-delete/restore operations. Only excluded legacy records can be
-- assigned their first annual number when explicitly restored from deletion.
create or replace function public.prevent_crm_objectnummer_update()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if old.crm_objectnummer is not null and new.crm_objectnummer is distinct from old.crm_objectnummer then
    raise exception 'crm_objectnummer is immutable' using errcode='23514';
  end if;
  if old.soft_deleted_at is not null and new.soft_deleted_at is null
     and old.crm_objectnummer ~ '^OBJ-[0-9]{6,}$' then
    new.crm_objectnummer := public.next_crm_objectnummer();
  end if;
  return new;
end $$;
revoke execute on function public.prevent_crm_objectnummer_update() from public, anon, authenticated;
grant execute on function public.prevent_crm_objectnummer_update() to service_role;
drop trigger objecten_crm_objectnummer_immutable on public.objecten;
create trigger objecten_crm_objectnummer_immutable
before update of crm_objectnummer, soft_deleted_at on public.objecten
for each row execute function public.prevent_crm_objectnummer_update();

comment on column public.objecten.crm_objectnummer is
  'Blijvend, uniek CRM-objectnummer in formaat OBJ-YYYY-NNN; jaarlijkse teller in Europe/Amsterdam, geen hergebruik.';

-- Validate full conversion, preserved excluded records and every original
-- property (not just identifiers). Any mismatch rolls back the migration.
do $$
begin
  if exists (
    select 1 from objectnummer_before b full join public.objecten o on o.id=b.id
    where b.id is null or o.id is null or b.content_hash is distinct from md5((to_jsonb(o)-'crm_objectnummer')::text)
  ) then raise exception 'Unexpected object mutation during number conversion'; end if;
  if exists (
    select 1 from bito_objectnummer_private.conversie c join public.objecten o on o.id=c.object_id
    where o.crm_objectnummer is distinct from coalesce(c.nieuw_nummer, c.oud_nummer)
  ) then raise exception 'Object number conversion mismatch'; end if;
  if (select count(*) from bito_objectnummer_private.conversie) <> (select count(*) from public.objecten) then
    raise exception 'Incomplete conversion mapping';
  end if;
  if exists (
    select 1 from public.objecten where soft_deleted_at is null
    group by split_part(crm_objectnummer,'-',2)
    having min(split_part(crm_objectnummer,'-',3)::bigint) <> 1
      or max(split_part(crm_objectnummer,'-',3)::bigint) <> count(*)
  ) then raise exception 'Annual conversion has gaps'; end if;
end $$;

commit;
