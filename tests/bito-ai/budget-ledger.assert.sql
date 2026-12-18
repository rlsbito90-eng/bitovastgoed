-- ONLY run on a newly prepared, empty ledger in a disposable DB, or within
-- the exact same transaction that installed the draft and will roll it back.
do $$
begin
  if (select enabled or paused from bito_ai_private.policy where singleton)
     is distinct from false or exists (select 1 from bito_ai_private.runs) then
    raise exception 'Refusing ledger assertions on a non-empty or enabled ledger';
  end if;
  if has_schema_privilege('anon','bito_ai_private','USAGE')
     or has_schema_privilege('authenticated','bito_ai_private','USAGE')
     or has_column_privilege('service_role','bito_ai_private.policy','enabled','UPDATE')
     or has_column_privilege('service_role','bito_ai_private.policy','monthly_limit_micros','UPDATE')
     or has_table_privilege('service_role','bito_ai_private.runs','DELETE')
     or not has_function_privilege('service_role','public.bito_ai_budget_reserve(uuid,uuid,text,text,bigint,bigint)','EXECUTE') then
    raise exception 'Unexpected data or runtime privileges';
  end if;
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname like 'bito_ai_budget_%'
      and (p.prosecdef or has_function_privilege('anon',p.oid,'EXECUTE')
        or has_function_privilege('authenticated',p.oid,'EXECUTE'))
  ) then raise exception 'Unsafe RPC access'; end if;
  if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='bito_ai_private' and c.relname in ('policy','runs') and c.relrowsecurity) <> 2 then
    raise exception 'RLS missing';
  end if;
end $$;

set local role service_role;
do $$
begin
  if public.bito_ai_budget_reserve('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000101',
    'concept','unit-test-model',1,12000) is distinct from false
    or public.bito_ai_budget_policy()->>'enabled' is distinct from 'false' then
    raise exception 'Disabled policy allowed a reservation';
  end if;
end $$;
reset role;

-- Synthetic pricing and IDs are confined to this assertion transaction.
update bito_ai_private.policy set enabled=true, pricing_verified=true, model='unit-test-model',
  input_rate_micros_per_million=1000000,output_rate_micros_per_million=2000000,
  provider_input_ceiling_tokens=10000,max_output_tokens=1000,max_input_bytes=1000,
  daily_limit_micros=24000,monthly_limit_micros=36000,daily_request_limit=3 where singleton;

set local role service_role;
do $$
declare
  actor uuid := '00000000-0000-4000-8000-000000000001';
  other uuid := '00000000-0000-4000-8000-000000000002';
  a uuid := '00000000-0000-4000-8000-000000000101';
  b uuid := '00000000-0000-4000-8000-000000000102';
  c uuid := '00000000-0000-4000-8000-000000000103';
  d uuid := '00000000-0000-4000-8000-000000000104';
  v bigint := (public.bito_ai_budget_policy()->>'policyVersion')::bigint;
  st jsonb;
begin
  if v <= 1 then raise exception 'Policy revision not incremented'; end if;
  if public.bito_ai_budget_reserve(actor,a,'concept','unit-test-model',v-1,12000) is distinct from false then raise exception 'Stale policy accepted'; end if;
  if public.bito_ai_budget_reserve(actor,a,'concept','unit-test-model',v,11999) is distinct from false then raise exception 'Under-reservation accepted'; end if;
  if public.bito_ai_budget_reserve(actor,a,'concept','unit-test-model',v,12000) is distinct from true then raise exception 'First reservation denied'; end if;
  if public.bito_ai_budget_reserve(other,a,'concept','unit-test-model',v,12000) is distinct from false then raise exception 'Global replay accepted'; end if;
  if public.bito_ai_budget_reserve(actor,b,'analyse','unit-test-model',v,12000) is distinct from true then raise exception 'Second reservation denied'; end if;
  if public.bito_ai_budget_reserve(actor,c,'analyse','unit-test-model',v,12000) is distinct from false then raise exception 'Day cap exceeded'; end if;
  st := public.bito_ai_budget_status();
  if (st->>'heldMicros')::numeric is distinct from 24000::numeric
     or (st->>'dayUsedMicros')::numeric is distinct from 24000::numeric
     or st->>'warning' is distinct from '50_percent' then raise exception 'Held totals or warning incorrect: %',st; end if;
  if public.bito_ai_budget_settle(other,a,'unit-test-model',100,10,120) is distinct from false then raise exception 'Wrong actor settlement accepted'; end if;
  if public.bito_ai_budget_settle(actor,a,'unit-test-model',100,10,120) is distinct from true then raise exception 'Actual settlement failed'; end if;
  if public.bito_ai_budget_settle(actor,a,'unit-test-model',100,10,120) is distinct from true then raise exception 'Idempotent settlement failed'; end if;
  if public.bito_ai_budget_reserve(actor,c,'analyse','unit-test-model',v,12000) is distinct from false then raise exception 'Actual + reserved cost ignored'; end if;
  if public.bito_ai_budget_settle(actor,b,'unit-test-model',0,0,0) is distinct from true then raise exception 'Zero charge settlement failed'; end if;
  if public.bito_ai_budget_reserve(actor,c,'analyse','unit-test-model',v,12000) is distinct from true then raise exception 'Freed budget not available'; end if;
  if public.bito_ai_budget_settle(actor,c,'unit-test-model',200,20,240) is distinct from true then raise exception 'Third settlement failed'; end if;
  if public.bito_ai_budget_reserve(actor,d,'analyse','unit-test-model',v,12000) is distinct from false then raise exception 'Daily request limit exceeded'; end if;
  st := public.bito_ai_budget_status();
  if (st->>'dayUsedMicros')::numeric is distinct from 360::numeric
    or (st->>'heldMicros')::numeric is distinct from 0::numeric
    or (st->>'dayRequests')::integer is distinct from 3 then raise exception 'Actual usage readback incorrect: %',st; end if;
end $$;
reset role;

-- Month and uncertainty tests use a second empty scenario, same temporary ledger.
delete from bito_ai_private.runs;
update bito_ai_private.policy set daily_limit_micros=24000,monthly_limit_micros=24000,
  daily_request_limit=10 where singleton;
set local role service_role;
do $$
declare
  a uuid := '00000000-0000-4000-8000-000000000201';
  actor uuid := '00000000-0000-4000-8000-000000000001';
  v bigint := (public.bito_ai_budget_policy()->>'policyVersion')::bigint;
begin
  if public.bito_ai_budget_reserve(actor,a,'concept','unit-test-model',v,12000) is distinct from true then raise exception 'Max charge reserve failed'; end if;
  if public.bito_ai_budget_settle(actor,a,'unit-test-model',10000,1000,12000) is distinct from true then raise exception 'Maximum charge proof failed'; end if;
end $$;
reset role;
-- On any date except the first of a month create a prior-day settled test charge.
-- On the first date, the deterministic calendar test below proves month accounting.
update bito_ai_private.runs set reserved_at=reserved_at-interval '1 day',settled_at=settled_at-interval '1 day'
where extract(day from clock_timestamp() at time zone 'Europe/Amsterdam') > 1;
set local role service_role;
do $$
declare
  b uuid := '00000000-0000-4000-8000-000000000202';
  c uuid := '00000000-0000-4000-8000-000000000203';
  actor uuid := '00000000-0000-4000-8000-000000000001';
  v bigint := (public.bito_ai_budget_policy()->>'policyVersion')::bigint;
  st jsonb;
begin
  if public.bito_ai_budget_reserve(actor,b,'concept','unit-test-model',v,12000) is distinct from true then raise exception 'Last monthly reservation denied'; end if;
  if public.bito_ai_budget_reserve(actor,c,'concept','unit-test-model',v,12000) is distinct from false then raise exception 'Month cap rejected incorrect amount'; end if;
  st := public.bito_ai_budget_status();
  if (st->>'monthUsedMicros')::numeric is distinct from 24000::numeric
     or st->>'warning' is distinct from 'limit' then raise exception 'Month limit readback failed'; end if;
  if public.bito_ai_budget_settle(actor,b,'unit-test-model',10001,0,0) is distinct from false then raise exception 'Ceiling breach accepted'; end if;
  if public.bito_ai_budget_policy()->>'enabled' is distinct from 'false'
    or (public.bito_ai_budget_status()->>'heldMicros')::numeric is distinct from 12000::numeric then raise exception 'Unverified charge did not fail closed'; end if;
  if public.bito_ai_budget_reserve(actor,c,'concept','unit-test-model',v,12000) is distinct from false then raise exception 'Paused budget accepted request'; end if;
  begin
    update bito_ai_private.policy set paused=false where singleton;
    raise exception 'Runtime was able to unpause';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- No automatic release on timeout, and all unknown costs are retained.
delete from bito_ai_private.runs;
update bito_ai_private.policy set paused=false where singleton;
set local role service_role;
do $$
declare
  a uuid := '00000000-0000-4000-8000-000000000301';
  actor uuid := '00000000-0000-4000-8000-000000000001';
  v bigint := (public.bito_ai_budget_policy()->>'policyVersion')::bigint;
begin
  if public.bito_ai_budget_reserve(actor,a,'concept','unit-test-model',v,12000) is distinct from true then raise exception 'Uncertain test reserve failed'; end if;
  if public.bito_ai_budget_uncertain(actor,a,'provider_uncertain') is distinct from true then raise exception 'Could not record uncertainty'; end if;
  if public.bito_ai_budget_uncertain(actor,a,'provider_uncertain') is distinct from true then raise exception 'Uncertainty replay failed'; end if;
  if public.bito_ai_budget_settle(actor,a,'unit-test-model',0,0,0) is distinct from false then raise exception 'Uncertain request released'; end if;
  if (public.bito_ai_budget_status()->>'heldMicros')::numeric is distinct from 12000::numeric
     or public.bito_ai_budget_status()->>'paused' is distinct from 'true'
     then raise exception 'Uncertain request not retained and paused'; end if;
end $$;
reset role;

-- Old unresolved reservations cannot disappear at midnight or month rollover.
delete from bito_ai_private.runs;
update bito_ai_private.policy set paused=false where singleton;
set local role service_role;
do $$
declare
  actor uuid := '00000000-0000-4000-8000-000000000001';
  v bigint := (public.bito_ai_budget_policy()->>'policyVersion')::bigint;
begin
  if public.bito_ai_budget_reserve(actor,'00000000-0000-4000-8000-000000000401','concept','unit-test-model',v,12000) is distinct from true then
    raise exception 'Stale test reserve failed';
  end if;
end $$;
reset role;
update bito_ai_private.runs set reserved_at=clock_timestamp()-interval '6 minutes';
set local role service_role;
do $$
declare
  v bigint := (public.bito_ai_budget_policy()->>'policyVersion')::bigint;
begin
  if public.bito_ai_budget_reserve('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000402',
    'concept','unit-test-model',v,12000) is distinct from false then raise exception 'Stale reserve allowed new request'; end if;
  if public.bito_ai_budget_status()->>'paused' is distinct from 'true'
    or (public.bito_ai_budget_status()->>'heldMicros')::numeric is distinct from 12000::numeric then
    raise exception 'Stale reservation not retained and paused';
  end if;
end $$;
reset role;

-- Deterministic rollover: 23:59 CET on Dec 31 to 00:01 CET on Jan 1.
-- Existing held row from a previous period retains its budget; the synthetic
-- settled row counts once in each affected period, never twice in one period.
update bito_ai_private.runs set reserved_at='2025-11-30 22:00:00+00';
insert into bito_ai_private.runs(request_id,user_id,mode,model,policy_version,
  input_rate_micros_per_million,output_rate_micros_per_million,max_input_tokens,max_output_tokens,
  reserved_micros,reserved_at,state,charge_micros,input_tokens,output_tokens,settled_at)
values ('00000000-0000-4000-8000-000000000501','00000000-0000-4000-8000-000000000001','concept',
  'unit-test-model',1,1000000,2000000,10000,1000,12000,'2025-12-31 22:59:00+00','settled',120,100,10,'2025-12-31 23:01:00+00');
do $$
declare t record;
begin
  select * into t from bito_ai_private.totals('2026-01-01 09:00:00+00');
  if t.day_used <> 12120 or t.month_used <> 12120 or t.held <> 12000 or t.day_requests <> 2 then
    raise exception 'Amsterdam year boundary incorrect: %',t;
  end if;
  select * into t from bito_ai_private.totals('2025-12-31 22:59:30+00');
  if t.day_used <> 12120 or t.month_used <> 12120 then raise exception 'Reservation period omitted'; end if;
  select * into t from bito_ai_private.totals('2026-02-01 09:00:00+00');
  if t.day_used <> 12000 or t.month_used <> 12000 or t.held <> 12000 then raise exception 'Old settled cost carried indefinitely'; end if;
end $$;

select 'PASS: RLS, RPC roles, disabled default, policy revision, replay, day/month/request caps, rounding, readback, uncertain/stale hold, Amsterdam rollover' as bito_ai_budget_proof;
