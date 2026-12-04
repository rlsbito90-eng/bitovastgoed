#!/usr/bin/env bash
# Restore rehearsal ONLY inside the two fresh PostgreSQL 17 CI containers.
# Never export a live/provider database; no dump or per-table digest is uploaded.
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "${GITHUB_HEAD_REF:-}" == feat/investeerdersportal-fundering ]] || exit 1
[[ "$#" == 2 && "$1" =~ ^[a-f0-9]{64}$ && "$2" =~ ^[a-f0-9]{64}$ && "$1" != "$2" ]] || exit 1
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
sql() {
  local container=$1 database=$2; shift 2
  docker exec -i "$container" psql -X -U postgres -d "$database" -qAt -v ON_ERROR_STOP=1 "$@"
}
fingerprint() {
  sql "$1" "$2" <<'SQL'
set timezone='UTC';
set datestyle='ISO, YMD';
set bytea_output='hex';
select format(
 'select %L, count(*), encode(sha256(convert_to(coalesce(string_agg(to_jsonb(t)::text,E''\n'' order by to_jsonb(t)::text collate "C"),''''),''UTF8'')),''hex'') from %I.%I t',
 n.nspname||'.'||c.relname,n.nspname,c.relname)
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where c.relkind='r' and n.nspname in ('public','auth','bito_portal_private','bito_connect_auth')
order by n.nspname,c.relname
\gexec
SQL
}
restore() {
  local container=$1 source=$2 target=$3 kind=$4
  [[ "$(docker inspect -f '{{.Config.Image}} {{.HostConfig.AutoRemove}}' "$container")" == 'postgres:17 true' ]]
  [[ "$(sql "$container" "$source" -c "select current_database()='$source' and current_setting('server_version_num')::int between 170000 and 179999 and to_regclass('auth.sessions') is not null and not exists(select 1 from pg_database where datname='$target')")" == t ]]
  if [[ "$kind" == crm ]]; then
    [[ "$(sql "$container" "$source" -c "select to_regnamespace('bito_portal_private') is not null and to_regnamespace('bito_connect_auth') is null and exists(select 1 from bito_portal_private.terms_evidence) and exists(select 1 from public.biedingen) and not exists(select 1 from bito_portal_private.settings where enabled)")" == t ]]
  else
    [[ "$(sql "$container" "$source" -c "select to_regnamespace('bito_connect_auth') is not null and to_regnamespace('bito_portal_private') is null")" == t ]]
  fi
  fingerprint "$container" "$source" > "$tmp/$kind.before"
  [[ -s "$tmp/$kind.before" ]]
  # pg_dump/restore use the container's own binaries and local Unix socket.
  # Database-only backup: no role passwords or cluster globals.
  docker exec "$container" pg_dump -U postgres -d "$source" -Fc > "$tmp/$kind.dump"
  [[ -s "$tmp/$kind.dump" ]]
  docker exec "$container" createdb -U postgres -T template0 "$target"
  docker exec -i "$container" pg_restore -U postgres -d "$target" --exit-on-error --single-transaction < "$tmp/$kind.dump"
  fingerprint "$container" "$target" > "$tmp/$kind.after"
  cmp -s "$tmp/$kind.before" "$tmp/$kind.after" || { echo "Restored $kind table data differs" >&2; exit 1; }
  wc -l < "$tmp/$kind.after" | tr -d '[:space:]' > "$tmp/$kind.count"
  # Prove a safe recovery state. Purge only synthetic sessions in the restored
  # copy, never the source; do not activate any worker or restore login secrets.
  sql "$container" "$target" <<'SQL'
begin;
delete from auth.sessions;
commit;
SQL
  [[ "$(sql "$container" "$target" -c 'select count(*)=0 from auth.sessions')" == t ]]
  if [[ "$kind" == crm ]]; then
    [[ "$(sql "$container" "$target" -c "select not exists(select 1 from bito_portal_private.settings where enabled) and not has_schema_privilege('anon','bito_portal_private','USAGE') and not has_schema_privilege('authenticated','bito_portal_private','USAGE') and not has_table_privilege('bito_portal_account_admin','bito_portal_private.accounts','SELECT') and has_function_privilege('bito_portal_account_admin','bito_portal_private.runtime_internal_session_exists(uuid,uuid)','EXECUTE')")" == t ]]
    [[ "$(sql "$container" "$target" -c "set role bito_portal_account_admin; select bito_portal_private.runtime_internal_session_exists('00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001')")" == f ]]
  else
    [[ "$(sql "$container" "$target" -c "select to_regnamespace('bito_portal_private') is null and not has_table_privilege('bito_portal_external_session','auth.sessions','SELECT') and has_function_privilege('bito_portal_external_session','bito_connect_auth.session_exists(uuid,uuid)','EXECUTE')")" == t ]]
    [[ "$(sql "$container" "$target" -c "set role bito_portal_external_session; select bito_connect_auth.session_exists('00000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000002')")" == f ]]
  fi
  # Check the source still matches its pre-backup snapshot.
  fingerprint "$container" "$source" > "$tmp/$kind.source-final"
  cmp -s "$tmp/$kind.before" "$tmp/$kind.source-final"
}
restore "$1" portal_ci portal_restore_ci crm
restore "$2" portal_auth_ci portal_auth_restore_ci auth
export RESTORE_CRM_TABLES=$(cat "$tmp/crm.count") RESTORE_AUTH_TABLES=$(cat "$tmp/auth.count")
node --input-type=module <<'NODE'
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
const crm=Number(process.env.RESTORE_CRM_TABLES),auth=Number(process.env.RESTORE_AUTH_TABLES);
assert.ok(Number.isInteger(crm)&&crm>=46&&Number.isInteger(auth)&&auth>=1);
assert.match(process.env.GITHUB_SHA,/^[a-f0-9]{40}$/);
writeFileSync('portal-ci-artifacts/v1-release/fresh-restore-evidence.json',JSON.stringify({
 scope:'synthetic database-only backup/restore; same disposable clusters, no cluster globals, provider storage or production data',
 checkout:process.env.GITHUB_SHA,databases:[{source:'portal_ci',restored:'portal_restore_ci',tables:crm},{source:'portal_auth_ci',restored:'portal_auth_restore_ci',tables:auth}],
 rowDigestsMatch:true,sourceUnchanged:true,closedPortal:true,restoredSessionsCleared:true,selectedAclChecks:true,oldSessionsDenied:true,releaseApproved:false
},null,2)+'\n');
NODE
echo 'PASS: both disposable database backups restored, table fingerprints equal, source unchanged, recovery access closed'
