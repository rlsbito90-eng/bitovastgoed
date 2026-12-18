#!/usr/bin/env bash
# Safe only for the disposable CI database. No CRM credentials or endpoints.
set -euo pipefail
if [[ "${PGHOST:-}" != "127.0.0.1" || "${PGDATABASE:-}" != "bito_ai_budget_ci" || "${PGUSER:-}" != "postgres" ]]; then
  echo "Refusing: proof requires the isolated local bito_ai_budget_ci database." >&2; exit 1
fi
psqlq() { psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
[[ "$(psqlq -c "select current_database() = 'bito_ai_budget_ci' and to_regnamespace('bito_ai_private') is null")" == t ]]
psqlq -c 'create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;'
psqlq -f supabase/migration-drafts/bito_ai_budget_v1.sql
# All scenario tests roll back, leaving only the disabled empty schema.
{ printf 'BEGIN;\n'; cat tests/bito-ai/budget-ledger.assert.sql; printf '\nROLLBACK;\n'; } | psqlq
[[ "$(psqlq -c 'select not enabled and not paused and not exists(select 1 from bito_ai_private.runs) from bito_ai_private.policy')" == t ]]

# Configure exclusively synthetic policy in the disposable DB. Exactly one
# reservation fits. No provider, API secret, or CRM data is used.
psqlq -c "update bito_ai_private.policy set enabled=true, pricing_verified=true, model='unit-test-model',
 input_rate_micros_per_million=1000000,output_rate_micros_per_million=2000000,
 provider_input_ceiling_tokens=10000,max_output_tokens=1000,max_input_bytes=1000,
 daily_limit_micros=12000,monthly_limit_micros=12000,daily_request_limit=10 where singleton"
version="$(psqlq -c 'select policy_version from bito_ai_private.policy where singleton')"
actor=00000000-0000-4000-8000-000000000001
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
reserve_sql() {
  printf "select public.bito_ai_budget_reserve('%s','%s','concept','unit-test-model',%s,12000);" "$actor" "$1" "$version"
}
# Holder keeps an accepted reservation uncommitted long enough for competitors
# to reach the same database mutex. Barrier is local file, not database state.
{
  printf 'BEGIN; SET LOCAL ROLE service_role;\n'
  reserve_sql '00000000-0000-4000-8000-000000001000'; printf '\n'
  printf '\\! touch %s/holder-ready\n' "$temp"
  printf 'select pg_sleep(2); COMMIT;\n'
} | psqlq >"$temp/holder" & holder_pid=$!
for _ in {1..100}; do [[ -e "$temp/holder-ready" ]] && break; sleep .05; done
[[ -e "$temp/holder-ready" ]] || { echo 'Holder did not reach barrier' >&2; exit 1; }
pids=()
for i in {1..8}; do
  req="$(printf '00000000-0000-4000-8000-%012d' "$i")"
  (psqlq -c "set role service_role; $(reserve_sql "$req")" >"$temp/competitor-$i") &
  pids+=("$!")
done
wait "$holder_pid"
for pid in "${pids[@]}"; do wait "$pid"; done
[[ "$(grep -c '^t$' "$temp/holder")" == 1 ]]
[[ "$(grep -h '^f$' "$temp"/competitor-* | wc -l | tr -d ' ')" == 8 ]]
[[ "$(psqlq -c "select count(*)=1 and sum(reserved_micros)=12000 from bito_ai_private.runs")" == t ]]
echo 'PASS: concurrent READ COMMITTED requests, exactly 1 accepted out of 9, 8 denied'

# Separate snapshot isolation test: waiter takes a REPEATABLE READ snapshot
# BEFORE a different transaction reserves. Updating the singleton must cause
# serialization failure instead of approving against the stale snapshot.
psqlq -c 'delete from bito_ai_private.runs'
{
  printf 'BEGIN ISOLATION LEVEL REPEATABLE READ; SET LOCAL ROLE service_role;\n'
  printf 'select policy_version from bito_ai_private.policy where singleton;\n'
  printf '\\! touch %s/snapshot-ready\n' "$temp"
  printf 'select pg_sleep(3);\n'
  reserve_sql '00000000-0000-4000-8000-000000002000'; printf '\nCOMMIT;\n'
} | psqlq >"$temp/snapshot" 2>"$temp/snapshot.err" & snapshot_pid=$!
for _ in {1..100}; do [[ -e "$temp/snapshot-ready" ]] && break; sleep .05; done
[[ -e "$temp/snapshot-ready" ]] || { echo 'Snapshot waiter did not reach barrier' >&2; exit 1; }
[[ "$(psqlq -c "set role service_role; $(reserve_sql '00000000-0000-4000-8000-000000003000')")" == t ]]
if wait "$snapshot_pid"; then echo 'FAIL: stale REPEATABLE READ transaction succeeded' >&2; exit 1; fi
grep -qi 'could not serialize access due to concurrent update' "$temp/snapshot.err"
[[ "$(psqlq -c "select count(*)=1 and sum(reserved_micros)=12000 from bito_ai_private.runs")" == t ]]
echo 'PASS: repeatable-read stale snapshot rejected; no excess reservation'
