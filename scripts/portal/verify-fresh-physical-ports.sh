#!/usr/bin/env bash
# Existing GitHub runner only; no cloud projects, no external database hosts.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
[[ "${GITHUB_ACTIONS:-}" == true && "${GITHUB_HEAD_REF:-}" == feat/investeerdersportal-fundering ]] || { echo 'Refusing outside dedicated Connect PR CI'; exit 1; }
command -v docker >/dev/null
command -v psql >/dev/null
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS PGSSLROOTCERT PGSSLCERT PGSSLKEY
export PGHOST=127.0.0.1 PGUSER=postgres PGPASSWORD=disposable_ci_only PGSSLMODE=disable
crm='' auth='' tmp='' harness=''
cleanup() {
  [[ -z "$tmp" ]] || rm -f "$tmp"
  [[ -z "$harness" ]] || rm -f "$harness"
  [[ -z "$crm" ]] || docker rm -f "$crm" >/dev/null 2>&1 || true
  [[ -z "$auth" ]] || docker rm -f "$auth" >/dev/null 2>&1 || true
}
trap cleanup EXIT
crm=$(docker run --rm -d -e POSTGRES_PASSWORD=disposable_ci_only -e POSTGRES_DB=portal_ci -p 127.0.0.1::5432 postgres:17)
auth=$(docker run --rm -d -e POSTGRES_PASSWORD=disposable_ci_only -e POSTGRES_DB=portal_auth_ci -p 127.0.0.1::5432 postgres:17)
export FRESH_CI_CRM_PORT=$(docker port "$crm" 5432/tcp | sed 's/^127\.0\.0\.1://')
export FRESH_CI_AUTH_PORT=$(docker port "$auth" 5432/tcp | sed 's/^127\.0\.0\.1://')
[[ "$FRESH_CI_CRM_PORT" =~ ^[0-9]+$ && "$FRESH_CI_AUTH_PORT" =~ ^[0-9]+$ && "$FRESH_CI_CRM_PORT" != "$FRESH_CI_AUTH_PORT" ]] || { echo 'Separate loopback ports required'; exit 1; }
for target in "$FRESH_CI_CRM_PORT:portal_ci" "$FRESH_CI_AUTH_PORT:portal_auth_ci"; do
  port=${target%:*}; db=${target#*:}
  ready=false
  for attempt in {1..30}; do
    if PGPORT="$port" PGDATABASE="$db" psql -X -Atqc 'select 1' >/dev/null 2>&1; then ready=true; break; fi
    sleep 1
  done
  [[ "$ready" == true ]] || { echo 'Disposable database not ready'; exit 1; }
done
export PGPORT="$FRESH_CI_CRM_PORT" PGDATABASE=portal_ci
pg() { psql -X -v ON_ERROR_STOP=1 "$@"; }
[[ "$(pg -Atc "select current_database()='portal_ci' and to_regnamespace('auth') is null and to_regnamespace('bito_portal_private') is null")" == t ]]
tmp=$(mktemp)
harness=$(mktemp docs/portal/tests/.fresh-ci-commit-XXXXXX.sql)
[[ "$(tail -n 1 docs/portal/crm-beveiliging.staging.sql)" == 'rollback;' ]]
sed '$s/^rollback;$/commit;/' docs/portal/crm-beveiliging.staging.sql > "$tmp"
pg -f docs/portal/tests/synthetic-crm.sql
pg -f "$tmp"
# Commit the existing candidate rehearsal ONLY in this extra disposable
# container. The standard verification still rolls back every candidate.
node --input-type=module - "$harness" <<'NODE'
import {readFileSync,writeFileSync} from 'node:fs';
const s=readFileSync('docs/portal/tests/assert-migration-candidates.sql','utf8');
const mark='-- Export only structural metadata before rollback, never data or paths.';
if(s.split(mark).length!==2||!s.includes('\nrollback;\n')||!s.includes('\\ir assert-fresh-workspace-rights.sql'))throw Error('Unexpected rehearsal shape');
writeFileSync(process.argv[2],s.split(mark)[0]+'\ncommit;\n');
NODE
pg -f "$harness"
PGPORT="$FRESH_CI_AUTH_PORT" PGDATABASE=portal_auth_ci pg -f docs/portal/tests/fresh-ci-auth-isolation.sql
node --test portal-server/test-fresh-physical-ports.mjs
echo 'PASS: fresh candidate committed only in disposable CRM container; independent auth container and limited physical logins'
