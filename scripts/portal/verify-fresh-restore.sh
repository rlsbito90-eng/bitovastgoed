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
# Compare effective privileges and executable function bodies as well as raw
# catalog ACLs. The same cluster supplies role definitions, not a restored
# cluster-global role backup. Store comparisons in the private temp directory.
effective() {
  sql "$1" "$2" <<'SQL'
set search_path='';
with roles as (
 select oid,rolname from pg_catalog.pg_roles where rolname like 'bito_portal_%'
), relations as (
 select c.oid,n.nspname,c.relname from pg_catalog.pg_class c
 join pg_catalog.pg_namespace n on n.oid=c.relnamespace
 where c.relkind in ('r','p','v','m','f') and n.nspname in ('public','auth','bito_portal_private','bito_connect_auth')
), functions as (
 select p.oid,n.nspname,p.proname,pg_catalog.pg_get_function_identity_arguments(p.oid) args
 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
 where p.prokind='f' and n.nspname in ('bito_portal_private','bito_connect_auth')
)
select pg_catalog.jsonb_build_object(
 'role',r.rolname,
 'schemaPrivileges',(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(n.nspname,pg_catalog.has_schema_privilege(r.oid,n.oid,'USAGE'),pg_catalog.has_schema_privilege(r.oid,n.oid,'CREATE')) order by n.nspname) from pg_catalog.pg_namespace n where n.nspname in ('public','auth','bito_portal_private','bito_connect_auth')),
 'tablePrivileges',(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(t.nspname,t.relname,pg_catalog.has_any_column_privilege(r.oid,t.oid,'SELECT,INSERT,UPDATE,REFERENCES'),pg_catalog.has_table_privilege(r.oid,t.oid,'DELETE,TRUNCATE,TRIGGER')) order by t.nspname,t.relname) from relations t),
 'functionPrivileges',(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(f.nspname,f.proname,f.args,pg_catalog.has_function_privilege(r.oid,f.oid,'EXECUTE')) order by f.nspname,f.proname,f.args) from functions f)
)::text from roles r order by r.rolname;
select 'function_body|'||n.nspname||'.'||p.proname||'('||pg_catalog.pg_get_function_identity_arguments(p.oid)||')|'||
 pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex')
 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
 where p.prokind='f' and n.nspname in ('bito_portal_private','bito_connect_auth')
 order by n.nspname,p.proname,pg_catalog.pg_get_function_identity_arguments(p.oid);
SQL
}
# Exercise the exact copied CHECK from the real fixture table, in a rollback
# transaction. LIKE copies CHECK/NOT NULL constraints but not foreign keys.
# No source or restored business records are modified by these probes.
brochure_constraint() {
  sql "$1" "$2" <<'SQL'
begin;
create temporary table restore_brochure_check
 (like bito_portal_private.released_brochures including constraints);
do $check$
declare
  payload bytea;
  rejected_constraint text;
begin
  insert into restore_brochure_check(publication_id,revision,data,active)
  values ('00000000-0000-4000-8000-000000000001',1,convert_to('%PDF-','UTF8'),true),
         ('00000000-0000-4000-8000-000000000001',2,convert_to('%PDF-'||repeat('x',20971515),'UTF8'),true);
  if (select count(*) from restore_brochure_check)<>2 then
    raise exception 'Valid size boundaries rejected';
  end if;
  foreach payload in array array[
    convert_to('%PDF','UTF8'),
    convert_to('NOTPDF','UTF8'),
    convert_to('%PDF-'||repeat('x',20971516),'UTF8')
  ] loop
    begin
      insert into restore_brochure_check(publication_id,revision,data,active)
      values ('00000000-0000-4000-8000-000000000001',3,payload,true);
      raise exception 'Invalid brochure passed copied CHECK';
    exception when check_violation then
      get stacked diagnostics rejected_constraint=constraint_name;
      if rejected_constraint<>'released_brochures_data_check' then raise;end if;
    end;
  end loop;
  if (select count(*) from restore_brochure_check)<>2 then
    raise exception 'Invalid brochure left persisted test rows';
  end if;
end $check$;
rollback;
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
  effective "$container" "$source" > "$tmp/$kind.rights-before"
  [[ -s "$tmp/$kind.rights-before" ]]
  fingerprint "$container" "$source" > "$tmp/$kind.before"
  [[ -s "$tmp/$kind.before" ]]
  # pg_dump/restore use the container's own binaries and local Unix socket.
  # Database-only backup: no role passwords or cluster globals.
  docker exec "$container" pg_dump -U postgres -d "$source" -Fc > "$tmp/$kind.dump"
  [[ -s "$tmp/$kind.dump" ]]
  docker exec "$container" createdb -U postgres -T template0 "$target"
  docker exec -i "$container" pg_restore -U postgres -d "$target" --exit-on-error --single-transaction < "$tmp/$kind.dump"
  effective "$container" "$target" > "$tmp/$kind.rights-after"
  cmp -s "$tmp/$kind.rights-before" "$tmp/$kind.rights-after" || { echo "Restored $kind effective privileges or function bodies differ" >&2; exit 1; }
  fingerprint "$container" "$target" > "$tmp/$kind.after"
  cmp -s "$tmp/$kind.before" "$tmp/$kind.after" || { echo "Restored $kind table data differs" >&2; exit 1; }
  wc -l < "$tmp/$kind.after" | tr -d '[:space:]' > "$tmp/$kind.count"
  if [[ "$kind" == crm ]]; then
    brochure_constraint "$container" "$source"
    brochure_constraint "$container" "$target"
    echo 'PASS: original and restored brochure CHECK accept both size boundaries and reject invalid size/header'
  fi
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
 rowDigestsMatch:true,sourceUnchanged:true,closedPortal:true,restoredSessionsCleared:true,selectedAclChecks:true,allTransportEffectiveRightsMatch:true,privateFunctionBodiesMatch:true,brochureConstraintBoundariesMatch:true,oldSessionsDenied:true,releaseApproved:false
},null,2)+'\n');
NODE
echo 'PASS: both disposable database backups restored, table fingerprints equal, source unchanged, recovery access closed'
