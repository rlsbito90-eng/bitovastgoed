-- PREPARED ONLY. Do not apply to production or register as a migration yet.
-- Run in a fresh private schema in a transaction. No CRM table is referenced.
-- USD micros (1 USD = 1,000,000). No active price/budget is seeded.
create schema bito_ai_private;
revoke all on schema bito_ai_private from public, anon, authenticated, service_role;
grant usage on schema bito_ai_private to service_role;

create table bito_ai_private.policy (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  pricing_verified boolean not null default false,
  paused boolean not null default false,
  model text check (model ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$'),
  input_rate_micros_per_million bigint check (input_rate_micros_per_million between 1 and 9007199254740991),
  output_rate_micros_per_million bigint check (output_rate_micros_per_million between 1 and 9007199254740991),
  provider_input_ceiling_tokens integer check (provider_input_ceiling_tokens > 0),
  max_output_tokens integer check (max_output_tokens between 1 and 4096),
  max_input_bytes integer check (max_input_bytes between 1 and 24000),
  daily_limit_micros bigint not null default 0 check (daily_limit_micros between 0 and 9007199254740991),
  monthly_limit_micros bigint not null default 0 check (monthly_limit_micros between 0 and 9007199254740991),
  daily_request_limit integer not null default 0 check (daily_request_limit between 0 and 1000),
  policy_version bigint not null default 1 check (policy_version between 1 and 9007199254740991),
  mutex_version bigint not null default 0,
  check (daily_limit_micros <= monthly_limit_micros),
  check (not enabled or (
    pricing_verified and model is not null and input_rate_micros_per_million is not null
    and output_rate_micros_per_million is not null and provider_input_ceiling_tokens is not null
    and max_output_tokens is not null and max_input_bytes is not null
    and daily_limit_micros > 0 and monthly_limit_micros > 0 and daily_request_limit > 0
  ))
);
insert into bito_ai_private.policy default values;

create table bito_ai_private.runs (
  request_id uuid primary key,
  user_id uuid not null,
  mode text not null check (mode in ('concept','samenvatting','analyse')),
  model text not null check (model ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$'),
  policy_version bigint not null,
  input_rate_micros_per_million bigint not null check (input_rate_micros_per_million > 0),
  output_rate_micros_per_million bigint not null check (output_rate_micros_per_million > 0),
  max_input_tokens integer not null check (max_input_tokens > 0),
  max_output_tokens integer not null check (max_output_tokens between 1 and 4096),
  reserved_micros bigint not null check (reserved_micros between 1 and 9007199254740991),
  reserved_at timestamptz not null,
  state text not null default 'reserved' check (state in ('reserved','settled','uncertain')),
  charge_micros bigint,
  input_tokens integer,
  output_tokens integer,
  settled_at timestamptz,
  uncertain_at timestamptz,
  uncertain_reason text check (uncertain_reason in ('provider_uncertain','usage_or_model_unverified','settlement_mismatch')),
  check (
    (state = 'reserved' and charge_micros is null and input_tokens is null and output_tokens is null
      and settled_at is null and uncertain_at is null and uncertain_reason is null)
    or (state = 'settled' and charge_micros is not null and charge_micros between 0 and reserved_micros
      and input_tokens is not null and input_tokens between 0 and max_input_tokens
      and output_tokens is not null and output_tokens between 0 and max_output_tokens
      and settled_at is not null and settled_at >= reserved_at and uncertain_at is null and uncertain_reason is null)
    or (state = 'uncertain' and charge_micros is null and input_tokens is null and output_tokens is null
      and settled_at is null and uncertain_at is not null and uncertain_reason is not null)
  )
);
create index bito_ai_runs_state_reserved_at_idx on bito_ai_private.runs (state, reserved_at);
create index bito_ai_runs_settled_at_idx on bito_ai_private.runs (settled_at) where state = 'settled';

alter table bito_ai_private.policy enable row level security;
alter table bito_ai_private.runs enable row level security;
revoke all on all tables in schema bito_ai_private from public, anon, authenticated, service_role;
grant select on bito_ai_private.policy, bito_ai_private.runs to service_role;
-- Application runtime cannot enable AI or alter pricing/limits; only pause and take mutex.
grant update (mutex_version, paused) on bito_ai_private.policy to service_role;
grant insert on bito_ai_private.runs to service_role;
grant update (state, charge_micros, input_tokens, output_tokens, settled_at, uncertain_at, uncertain_reason)
  on bito_ai_private.runs to service_role;

-- Every policy change except the mutex increments the revision. The application
-- cannot call reserve with a stale policy. Never use SECURITY DEFINER.
create function bito_ai_private.bump_policy_version() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if current_user = 'service_role' and old.paused and not new.paused then
    raise exception 'Runtime mag Bito AI niet heractiveren' using errcode = '42501';
  end if;
  if (to_jsonb(new) - 'mutex_version' - 'policy_version') is distinct from
     (to_jsonb(old) - 'mutex_version' - 'policy_version') then
    new.policy_version := old.policy_version + 1;
  else
    new.policy_version := old.policy_version;
  end if;
  return new;
end $$;
create trigger bito_ai_policy_version before update on bito_ai_private.policy
  for each row execute function bito_ai_private.bump_policy_version();

-- Exact numeric rounding mirrors the server's bigint calculation.
create function bito_ai_private.cost_micros(p_input integer, p_output integer, p_input_rate bigint, p_output_rate bigint)
returns numeric language sql immutable strict security invoker set search_path = pg_catalog as $$
  select ceil((p_input::numeric * p_input_rate + p_output::numeric * p_output_rate) / 1000000::numeric);
$$;

-- All pending/uncertain reservations, including previous periods, reduce the
-- current budget. Known charges use the reservation OR settlement period:
-- crossing a calendar boundary cannot silently free an in-flight reservation.
create function bito_ai_private.totals(p_now timestamptz)
returns table (day_used numeric, month_used numeric, day_requests bigint, held numeric, open_count bigint)
language sql stable security invoker set search_path = pg_catalog as $$
  with bounds as (
    select date_trunc('day', p_now at time zone 'Europe/Amsterdam') at time zone 'Europe/Amsterdam' as day_start,
           date_trunc('month', p_now at time zone 'Europe/Amsterdam') at time zone 'Europe/Amsterdam' as month_start,
           (date_trunc('day', p_now at time zone 'Europe/Amsterdam') + interval '1 day') at time zone 'Europe/Amsterdam' as day_end,
           (date_trunc('month', p_now at time zone 'Europe/Amsterdam') + interval '1 month') at time zone 'Europe/Amsterdam' as month_end
  )
  select
    coalesce(sum(case when r.state <> 'settled' then r.reserved_micros
      when (r.reserved_at >= b.day_start and r.reserved_at < b.day_end)
        or (r.settled_at >= b.day_start and r.settled_at < b.day_end) then r.charge_micros else 0 end), 0),
    coalesce(sum(case when r.state <> 'settled' then r.reserved_micros
      when (r.reserved_at >= b.month_start and r.reserved_at < b.month_end)
        or (r.settled_at >= b.month_start and r.settled_at < b.month_end) then r.charge_micros else 0 end), 0),
    count(*) filter (where r.state <> 'settled'
      or (r.reserved_at >= b.day_start and r.reserved_at < b.day_end)
      or (r.settled_at >= b.day_start and r.settled_at < b.day_end)),
    coalesce(sum(r.reserved_micros) filter (where r.state <> 'settled'), 0),
    count(*) filter (where r.state <> 'settled')
  from bito_ai_private.runs r cross join bounds b;
$$;

-- Public wrappers are security INVOKER, and execute is granted only to service_role.
-- UPDATE the singleton before reading ledger totals. Unlike a bare advisory or
-- row lock, this also rejects stale snapshots at repeatable-read/serializable.
create function public.bito_ai_budget_reserve(
  p_user_id uuid, p_request_id uuid, p_mode text, p_model text,
  p_policy_version bigint, p_reservation_micros bigint
) returns boolean language plpgsql volatile security invoker set search_path = pg_catalog as $$
declare
  cfg bito_ai_private.policy%rowtype;
  usage record;
  reservation numeric;
  now_at timestamptz;
begin
  if p_user_id is null or p_request_id is null or p_mode is null
     or p_mode not in ('concept','samenvatting','analyse') or p_model is null
     or p_policy_version is null or p_reservation_micros is null then return false; end if;
  update bito_ai_private.policy set mutex_version = mutex_version + 1 where singleton returning * into cfg;
  if not found or not cfg.enabled or not cfg.pricing_verified or cfg.paused
    or cfg.model is distinct from p_model or cfg.policy_version is distinct from p_policy_version then return false; end if;
  now_at := clock_timestamp();
  if exists (select 1 from bito_ai_private.runs where state = 'uncertain'
    or (state = 'reserved' and reserved_at <= now_at - interval '5 minutes')) then
    update bito_ai_private.policy set paused = true where singleton;
    return false;
  end if;
  reservation := bito_ai_private.cost_micros(cfg.provider_input_ceiling_tokens, cfg.max_output_tokens,
    cfg.input_rate_micros_per_million, cfg.output_rate_micros_per_million);
  if reservation is null or reservation < 1 or reservation <> p_reservation_micros
     or reservation > cfg.daily_limit_micros or reservation > cfg.monthly_limit_micros
     or exists (select 1 from bito_ai_private.runs where request_id = p_request_id) then return false; end if;
  select * into usage from bito_ai_private.totals(now_at);
  if usage.day_requests >= cfg.daily_request_limit or usage.day_used + reservation > cfg.daily_limit_micros
     or usage.month_used + reservation > cfg.monthly_limit_micros then return false; end if;
  insert into bito_ai_private.runs (request_id,user_id,mode,model,policy_version,
    input_rate_micros_per_million,output_rate_micros_per_million,max_input_tokens,max_output_tokens,
    reserved_micros,reserved_at)
  values (p_request_id,p_user_id,p_mode,cfg.model,cfg.policy_version,
    cfg.input_rate_micros_per_million,cfg.output_rate_micros_per_million,
    cfg.provider_input_ceiling_tokens,cfg.max_output_tokens,reservation::bigint,now_at);
  return true;
end $$;

create function public.bito_ai_budget_settle(
  p_user_id uuid, p_request_id uuid, p_model text,
  p_input_tokens integer, p_output_tokens integer, p_charge_micros bigint
) returns boolean language plpgsql volatile security invoker set search_path = pg_catalog as $$
declare
  run bito_ai_private.runs%rowtype;
  calculated numeric;
begin
  update bito_ai_private.policy set mutex_version = mutex_version + 1 where singleton;
  if not found then return false; end if;
  select * into run from bito_ai_private.runs where request_id = p_request_id and user_id = p_user_id;
  if not found then return false; end if;
  if run.state = 'settled' then
    if run.model is not distinct from p_model and run.input_tokens is not distinct from p_input_tokens
       and run.output_tokens is not distinct from p_output_tokens and run.charge_micros is not distinct from p_charge_micros
       then return true; end if;
    update bito_ai_private.policy set paused = true where singleton;
    return false;
  end if;
  if run.state <> 'reserved' then return false; end if;
  calculated := bito_ai_private.cost_micros(p_input_tokens,p_output_tokens,
    run.input_rate_micros_per_million,run.output_rate_micros_per_million);
  if p_model is distinct from run.model or p_input_tokens is null or p_input_tokens not between 0 and run.max_input_tokens
    or p_output_tokens is null or p_output_tokens not between 0 and run.max_output_tokens
    or p_charge_micros is null or calculated is null or calculated <> p_charge_micros
    or calculated > run.reserved_micros then
    update bito_ai_private.runs set state='uncertain', uncertain_at=clock_timestamp(), uncertain_reason='settlement_mismatch'
      where request_id=run.request_id;
    update bito_ai_private.policy set paused=true where singleton;
    return false;
  end if;
  update bito_ai_private.runs set state='settled',charge_micros=p_charge_micros,
    input_tokens=p_input_tokens,output_tokens=p_output_tokens,settled_at=greatest(clock_timestamp(),run.reserved_at)
    where request_id=run.request_id;
  return true;
end $$;

create function public.bito_ai_budget_uncertain(p_user_id uuid, p_request_id uuid, p_reason text)
returns boolean language plpgsql volatile security invoker set search_path = pg_catalog as $$
declare
  run bito_ai_private.runs%rowtype;
begin
  if p_reason is null or p_reason not in ('provider_uncertain','usage_or_model_unverified') then return false; end if;
  update bito_ai_private.policy set mutex_version=mutex_version+1 where singleton;
  if not found then return false; end if;
  select * into run from bito_ai_private.runs where request_id=p_request_id and user_id=p_user_id;
  if not found or run.state='settled' then return false; end if;
  if run.state='reserved' then
    update bito_ai_private.runs set state='uncertain',uncertain_at=clock_timestamp(),uncertain_reason=p_reason
      where request_id=run.request_id;
  end if;
  update bito_ai_private.policy set paused=true where singleton;
  return true;
end $$;

create function public.bito_ai_budget_policy()
returns jsonb language sql stable security invoker set search_path = pg_catalog as $$
  select jsonb_build_object(
    'enabled', enabled and not paused, 'pricingVerified', pricing_verified, 'model', model,
    'policyVersion', policy_version, 'inputRateMicrosPerMillion', input_rate_micros_per_million,
    'outputRateMicrosPerMillion', output_rate_micros_per_million,
    'providerInputCeilingTokens', provider_input_ceiling_tokens, 'maxOutputTokens', max_output_tokens,
    'maxInputBytes', max_input_bytes, 'dailyLimitMicros', daily_limit_micros,
    'monthlyLimitMicros', monthly_limit_micros, 'dailyRequestLimit', daily_request_limit
  ) from bito_ai_private.policy where singleton;
$$;

create function public.bito_ai_budget_status()
returns jsonb language sql stable security invoker set search_path = pg_catalog as $$
  select jsonb_build_object(
    'enabled', cfg.enabled and not cfg.paused, 'paused', cfg.paused,
    'dayUsedMicros', u.day_used, 'monthUsedMicros', u.month_used, 'heldMicros', u.held,
    'dayLimitMicros', cfg.daily_limit_micros, 'monthLimitMicros', cfg.monthly_limit_micros,
    'dayRequests', u.day_requests, 'dayRequestLimit', cfg.daily_request_limit, 'openCount', u.open_count,
    'warning', case when cfg.paused then 'paused' when not cfg.enabled then 'disabled'
      when u.month_used >= cfg.monthly_limit_micros then 'limit'
      when u.month_used * 100 >= cfg.monthly_limit_micros::numeric * 80 then '80_percent'
      when u.month_used * 100 >= cfg.monthly_limit_micros::numeric * 50 then '50_percent'
      else 'ok' end
  ) from bito_ai_private.policy cfg cross join lateral bito_ai_private.totals(statement_timestamp()) u
  where cfg.singleton;
$$;

revoke all on all functions in schema bito_ai_private from public, anon, authenticated, service_role;
grant execute on function bito_ai_private.bump_policy_version() to service_role;
grant execute on function bito_ai_private.cost_micros(integer,integer,bigint,bigint) to service_role;
grant execute on function bito_ai_private.totals(timestamptz) to service_role;

revoke all on function public.bito_ai_budget_reserve(uuid,uuid,text,text,bigint,bigint),
  public.bito_ai_budget_settle(uuid,uuid,text,integer,integer,bigint),
  public.bito_ai_budget_uncertain(uuid,uuid,text),
  public.bito_ai_budget_policy(), public.bito_ai_budget_status()
from public, anon, authenticated, service_role;
grant execute on function public.bito_ai_budget_reserve(uuid,uuid,text,text,bigint,bigint),
  public.bito_ai_budget_settle(uuid,uuid,text,integer,integer,bigint),
  public.bito_ai_budget_uncertain(uuid,uuid,text),
  public.bito_ai_budget_policy(), public.bito_ai_budget_status() to service_role;
