#!/usr/bin/env bash
# Validate the production-shaped rehearsal on a disposable PostgreSQL service.
# Only target name differs. No production connections, credentials or application data.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
[[ "${PGHOST:-}" == 127.0.0.1 && "${PGDATABASE:-}" == portal_ci && "${PGUSER:-}" == postgres && "${PGPASSWORD:-}" == disposable_ci_only && "${PGPORT:-}" =~ ^[0-9]+$ ]]
[[ -z "${PGSERVICE:-}${PGSERVICEFILE:-}${PGHOSTADDR:-}${PGOPTIONS:-}" ]]
pg() { psql -X -v ON_ERROR_STOP=1 "$@"; }
[[ "$(pg -Atc "select current_database()='portal_ci' and to_regnamespace('bito_portal_private') is null and not exists(select 1 from pg_roles where rolname like 'bito_portal_%')")" == t ]]
pg <<'SQL'
set createrole_self_grant='set,inherit';
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create role bito_portal_budget_worker nologin noinherit nobypassrls;
create role bito_connect_exec_budget_executor nologin noinherit nobypassrls;
create schema bito_portal_private;
revoke all on schema bito_portal_private from public;
do $fixture$
begin
 for i in 1..46 loop
  execute format('create table bito_portal_private.fixture_%s(id integer)',i);
  execute format('alter table bito_portal_private.fixture_%s enable row level security',i);
 end loop;
end $fixture$;
create function bito_portal_private.consume_request_budget(text,text) returns boolean language sql security definer set search_path='' as 'select false';
grant create on schema bito_portal_private to bito_connect_exec_budget_executor;
alter function bito_portal_private.consume_request_budget(text,text) owner to bito_connect_exec_budget_executor;
revoke create on schema bito_portal_private from bito_connect_exec_budget_executor;
revoke all on function bito_portal_private.consume_request_budget(text,text) from public;
grant execute on function bito_portal_private.consume_request_budget(text,text) to bito_portal_budget_worker;
create function bito_portal_private.runtime_internal_session_exists(uuid,uuid) returns boolean language sql set search_path='' as 'select false';
revoke all on function bito_portal_private.runtime_internal_session_exists(uuid,uuid) from public;
SQL
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
source=docs/portal/release-review/internal-budget-production-rehearsal.sql
python3 - "$source" "$tmp" <<'PY'
import pathlib, sys
source = pathlib.Path(sys.argv[1]).read_text()
needle = "current_database()<>'postgres'"
assert source.count(needle) == 1
assert source.count("\nrollback;\n") == 1
assert "\ncommit;\n" not in source.lower()
pathlib.Path(sys.argv[2]).write_text(source.replace(needle, "current_database()<>'portal_ci'"))
PY
pg -f "$tmp"
# Verify the original baseline independently after rollback.
[[ "$(pg -Atc "select count(*)=46 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='bito_portal_private' and c.relkind='r'")" == t ]]
[[ "$(pg -Atc "select not exists(select 1 from pg_roles where rolname in ('bito_portal_internal_budget','bito_connect_exec_internal_budget')) and to_regclass('bito_portal_private.internal_request_budgets') is null and to_regprocedure('bito_portal_private.consume_internal_request_budget(text)') is null")" == t ]]
echo 'CONNECT_INTERNAL_BUDGET_PRODUCTION_SHAPED_REHEARSAL_PASS'

# Also prove the permanent, closed variant on the same disposable database.
# No production connection and no synthetic request counters persist.
install=docs/portal/release-review/internal-budget-closed-install.sql
python3 - "$install" "$tmp" <<'PY'
import pathlib, sys
source = pathlib.Path(sys.argv[1]).read_text()
needle = "current_database()<>'postgres'"
assert source.count(needle) == 1
assert source.count("\ncommit;\n") == 1
assert "\nrollback;\n" not in source.lower()
assert "for n in 1..120" not in source
pathlib.Path(sys.argv[2]).write_text(source.replace(needle, "current_database()<>'portal_ci'"))
PY
pg -f "$tmp"
# Read through a separate connection to prove the closed transaction committed.
[[ "$(pg -Atc "select count(*)=47 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='bito_portal_private' and c.relkind='r'")" == t ]]
[[ "$(pg -Atc "select count(*)=2 and bool_and(not rolcanlogin and not rolbypassrls and not rolsuper and not rolinherit) from pg_roles where rolname in ('bito_portal_internal_budget','bito_connect_exec_internal_budget')")" == t ]]
[[ "$(pg -Atc "select not exists(select 1 from pg_roles where rolname like 'bito_portal_%' and rolcanlogin) and not exists(select 1 from bito_portal_private.internal_request_budgets)")" == t ]]
echo 'CONNECT_INTERNAL_BUDGET_CLOSED_INSTALL_PASS'
