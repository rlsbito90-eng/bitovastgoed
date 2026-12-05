\set ON_ERROR_STOP on
begin;
do $$ begin if current_database()<>'portal_ci' then raise exception 'Not disposable';end if;end $$;
-- Timing policy proof, not a release gate or a production migration.
-- Fixed calendar dates are midnight Europe/Amsterdam. Agreement and first
-- publication use their actual timestamps. An unstarted publication-based
-- mandate has no invented end date.
create function bito_portal_private.resolve_initial_mandate_period(
 p_mode text,p_days integer,p_agreed timestamptz,p_fixed_date date default null,p_first_publication timestamptz default null
) returns jsonb language plpgsql stable set search_path='' as $$
declare start_at timestamptz; end_at timestamptz;
begin
 if p_mode is null or p_mode not in ('publicatie','akkoord','handmatig') or p_days is null or p_days not in (14,30,45,60,90) or p_agreed is null or not isfinite(p_agreed) then raise exception 'invalid_mandate_timing';end if;
 if (p_mode='handmatig') is distinct from (p_fixed_date is not null) then raise exception 'invalid_mandate_timing';end if;
 if p_fixed_date is not null and not isfinite(p_fixed_date) then raise exception 'invalid_mandate_timing';end if;
 if p_first_publication is not null and (not isfinite(p_first_publication) or p_first_publication<p_agreed) then raise exception 'invalid_publication_time';end if;
 start_at:=case p_mode when 'publicatie' then p_first_publication when 'akkoord' then p_agreed else p_fixed_date::timestamp at time zone 'Europe/Amsterdam' end;
 if start_at<p_agreed then raise exception 'start_before_agreement';end if;
 if start_at is not null then
  end_at:=((start_at at time zone 'Europe/Amsterdam')+make_interval(days=>p_days)) at time zone 'Europe/Amsterdam';
 end if;
 return jsonb_build_object('startwijze',p_mode,'start',start_at,'einde',end_at,'dagen',p_days);
end $$;
revoke all on function bito_portal_private.resolve_initial_mandate_period(text,integer,timestamptz,date,timestamptz) from public,anon,authenticated,service_role,portal_ci_offer_reader,portal_ci_agreement_user,portal_ci_mandate_link_user;
grant execute on function bito_portal_private.resolve_initial_mandate_period(text,integer,timestamptz,date,timestamptz) to portal_ci_mandate_executor;
commit;
