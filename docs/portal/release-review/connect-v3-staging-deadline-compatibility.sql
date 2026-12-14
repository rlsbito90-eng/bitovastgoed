-- Staging-only correction from tested 799b3fc920c9e3e3c902e106ffbb5f6fbab83a96.
-- Verify branch identity separately. No new grants, login, trigger or runtime changes.
do $staging_deadline$
begin
  if current_user<>'postgres' or session_user<>'postgres'
    or not exists(select 1 from seller_v3_review.pilot_control where singleton and staging_ref='omdxaxicsolspjzbsjfb' and not runtime_enabled)
    or not exists(select 1 from pg_constraint where conrelid='seller_v3_review.pilot_control'::regclass and conname='seller_v3_sealed_runtime' and convalidated)
    or exists(select 1 from pg_roles where rolname in ('bito_v3_seller_exec','bito_v3_admin_exec','bito_v3_scan_exec','bito_v3_transfer_exec'))
    or seller_v3_review.pilot_open()
    then raise exception 'Sealed staging prerequisite failed';end if;
  if exists(select 1 from pg_attribute where attrelid='public.biedingen'::regclass and attname='geldig_tot_tijd' and attnum>0 and not attisdropped)
    or exists(select 1 from pg_constraint where conrelid='public.biedingen'::regclass and conname='bieding_deadline_time_requires_date') then
    raise exception 'Unexpected existing deadline column or constraint';
  end if;
    alter table public.biedingen add column geldig_tot_tijd time without time zone;
    alter table public.biedingen add constraint bieding_deadline_time_requires_date check (
      geldig_tot_tijd is null or (geldig_tot is not null and isfinite(geldig_tot) and geldig_tot_tijd < '24:00:00'::time without time zone
      and (((geldig_tot+geldig_tot_tijd) at time zone 'Europe/Amsterdam') at time zone 'Europe/Amsterdam')=(geldig_tot+geldig_tot_tijd))
    );
  if seller_v3_review.pilot_open() then raise exception 'Runtime opened';end if;
end $staging_deadline$;
