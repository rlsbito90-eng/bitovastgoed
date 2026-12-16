-- Closed review candidate. DO NOT install before isolated RLS and rollback acceptance.
begin;
create table public.dashboard_aandacht_review (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 object_id uuid not null references public.objecten(id) on delete cascade,
 sleutel text not null check(length(sleutel) between 1 and 8000),
 mode text not null check(mode in ('wachten','uitgesteld','heropenen')),
 review_on date,
 reason text not null default '' check(length(reason)<=300),
 primary key(user_id,object_id),
 check((mode='heropenen' and review_on is null) or (mode<>'heropenen' and review_on is not null and length(trim(reason))>0))
);
alter table public.dashboard_aandacht_review enable row level security;
revoke all on public.dashboard_aandacht_review from public,anon,authenticated;
grant select,insert,update on public.dashboard_aandacht_review to authenticated;
create policy aandacht_review_read on public.dashboard_aandacht_review for select to authenticated using (
 user_id=(select auth.uid()) and public.is_intern_gebruiker((select auth.uid())) and exists(select 1 from public.objecten o where o.id=object_id and o.soft_deleted_at is null)
);
create policy aandacht_review_insert on public.dashboard_aandacht_review for insert to authenticated with check (
 user_id=(select auth.uid()) and public.is_intern_gebruiker((select auth.uid())) and exists(select 1 from public.objecten o where o.id=object_id and o.soft_deleted_at is null)
 and (mode='heropenen' or review_on between (now() at time zone 'Europe/Amsterdam')::date+1 and (now() at time zone 'Europe/Amsterdam')::date+90)
);
create policy aandacht_review_update on public.dashboard_aandacht_review for update to authenticated using (
 user_id=(select auth.uid()) and public.is_intern_gebruiker((select auth.uid())) and exists(select 1 from public.objecten o where o.id=object_id and o.soft_deleted_at is null)
) with check (
 user_id=(select auth.uid()) and public.is_intern_gebruiker((select auth.uid())) and exists(select 1 from public.objecten o where o.id=object_id and o.soft_deleted_at is null)
 and (mode='heropenen' or review_on between (now() at time zone 'Europe/Amsterdam')::date+1 and (now() at time zone 'Europe/Amsterdam')::date+90)
);
commit;
