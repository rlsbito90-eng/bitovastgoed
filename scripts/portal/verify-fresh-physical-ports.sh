#!/usr/bin/env bash
# Existing GitHub runner only; no cloud projects, no external database hosts.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
[[ "${GITHUB_ACTIONS:-}" == true && "${GITHUB_HEAD_REF:-}" == feat/investeerdersportal-fundering ]] || { echo 'Refusing outside dedicated Connect PR CI'; exit 1; }
command -v docker >/dev/null
command -v psql >/dev/null
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS PGSSLROOTCERT PGSSLCERT PGSSLKEY
export PGHOST=127.0.0.1 PGUSER=postgres PGPASSWORD=disposable_ci_only PGSSLMODE=disable
crm='' auth='' tmp='' harness='' restore_catalogs=''
cleanup() {
  [[ -z "$tmp" ]] || rm -f "$tmp"
  [[ -z "$harness" ]] || rm -f "$harness"
  [[ -z "$restore_catalogs" ]] || rm -rf "$restore_catalogs"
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
pg -f docs/portal/tests/fresh-ci-crm-session.sql
PGPORT="$FRESH_CI_AUTH_PORT" PGDATABASE=portal_auth_ci pg -f docs/portal/tests/fresh-ci-auth-isolation.sql
node --test portal-server/test-fresh-physical-ports.mjs
# Capture the ACTUAL committed disposable fresh catalog, not the legacy fixture.
# These reports are review evidence only. No roles, grants, or SQL are promoted.
export RELEASE_REVIEW_DIR=portal-ci-artifacts/v1-release
mkdir -p "$RELEASE_REVIEW_DIR"
catalog_review() {
 pg -qAt <<'CATALOG'
begin read only;
with
 rels as (
  select c.oid,c.relname,c.relowner,c.relacl,c.relrowsecurity,c.relforcerowsecurity,n.nspname
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where c.relkind in ('r','p','v','m','S')
   and (n.nspname in ('bito_portal_private','bito_connect_auth')
    or (n.nspname='public' and c.relname in ('objecten','relaties','relatie_contactpersonen','object_pipeline','taken','biedingen','bieding_audit_events','object_fotos','object_documenten','user_roles','notification_preferences','notification_events','notification_deliveries'))
    or (n.nspname='auth' and c.relname in ('users','sessions')))
 ),
 funcs as (
  select p.oid,p.proowner,p.proacl,p.prosecdef,p.proconfig,n.nspname,
   n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as signature
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where p.prokind='f' and (n.nspname in ('bito_portal_private','bito_connect_auth')
   or p.oid in (select t.tgfoid from pg_trigger t join rels r on r.oid=t.tgrelid where not t.tgisinternal)
   or (n.nspname='public' and p.proname='is_intern_gebruiker')
   or (n.nspname='auth' and p.proname='uid'))
 ),
 namespaces as (select oid,nspname,nspowner,nspacl from pg_namespace where nspname in ('bito_portal_private','bito_connect_auth','public','auth')),
 roles as (select oid,rolname,rolcanlogin,rolsuper,rolinherit,rolbypassrls,rolcreaterole,rolcreatedb,rolreplication from pg_roles where rolname like 'portal_ci_fresh_%' or rolname like 'bito_portal_%'),
 deps as (
  select distinct pg_describe_object(d.classid,d.objid,d.objsubid) as source,pg_describe_object(d.refclassid,d.refobjid,d.refobjsubid) as target,d.deptype
  from pg_depend d
  where (d.classid='pg_proc'::regclass and d.objid in(select oid from funcs))
   or (d.classid='pg_class'::regclass and d.objid in(select oid from rels))
   or (d.classid='pg_constraint'::regclass and d.objid in(select oid from pg_constraint where conrelid in(select oid from rels)))
   or (d.classid='pg_trigger'::regclass and d.objid in(select oid from pg_trigger where tgrelid in(select oid from rels) and not tgisinternal))
   or (d.classid='pg_policy'::regclass and d.objid in(select oid from pg_policy where polrelid in(select oid from rels)))
 )
select jsonb_pretty(jsonb_build_object(
 'scope','committed disposable CI catalog, metadata only, not production',
 'database',current_database(),'readOnly',current_setting('transaction_read_only'),
 'schemas',(select coalesce(jsonb_agg(jsonb_build_object('name',nspname,'owner',pg_get_userbyid(nspowner),'acl',coalesce(nspacl,acldefault('n',nspowner))) order by nspname),'[]') from namespaces),
 'roles',(select coalesce(jsonb_agg(jsonb_build_object('name',rolname,'login',rolcanlogin,'superuser',rolsuper,'inherit',rolinherit,'bypassRls',rolbypassrls,'createRole',rolcreaterole,'createDb',rolcreatedb,'replication',rolreplication) order by rolname),'[]') from roles),
 'memberships',(select coalesce(jsonb_agg(jsonb_build_object('member',pg_get_userbyid(m.member),'role',pg_get_userbyid(m.roleid),'adminOption',m.admin_option,'inheritOption',m.inherit_option,'setOption',m.set_option) order by m.member,m.roleid),'[]') from pg_auth_members m where m.member in(select oid from roles) or m.roleid in(select oid from roles)),
 'relations',(select coalesce(jsonb_agg(jsonb_build_object('schema',r.nspname,'name',r.relname,'owner',pg_get_userbyid(r.relowner),'rls',r.relrowsecurity,'forceRls',r.relforcerowsecurity,'acl',coalesce(r.relacl,acldefault('r',r.relowner)),
  'columns',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'required',a.attnotnull,'acl',coalesce(a.attacl,'{}'::aclitem[])) order by a.attnum) from pg_attribute a where a.attrelid=r.oid and a.attnum>0 and not a.attisdropped)) order by r.nspname,r.relname),'[]') from rels r),
 'functions',(select coalesce(jsonb_agg(jsonb_build_object('signature',signature,'schema',nspname,'owner',pg_get_userbyid(proowner),'securityDefiner',prosecdef,'searchPath',(select x from unnest(proconfig) x where x like 'search_path=%' limit 1),'acl',coalesce(proacl,acldefault('f',proowner))) order by signature),'[]') from funcs),
 'policies',(select coalesce(jsonb_agg(jsonb_build_object('schema',p.schemaname,'table',p.tablename,'name',p.policyname,'roles',p.roles,'command',p.cmd,'permissive',p.permissive,'using',p.qual,'check',p.with_check) order by p.schemaname,p.tablename,p.policyname),'[]') from pg_policies p join rels r on r.nspname=p.schemaname and r.relname=p.tablename),
 'constraints',(select coalesce(jsonb_agg(jsonb_build_object('schema',r.nspname,'table',r.relname,'name',k.conname,'definition',pg_get_constraintdef(k.oid)) order by r.nspname,r.relname,k.conname),'[]') from pg_constraint k join rels r on r.oid=k.conrelid),
 'indexes',(select coalesce(jsonb_agg(jsonb_build_object('schema',r.nspname,'table',r.relname,'definition',pg_get_indexdef(i.indexrelid)) order by r.nspname,r.relname,i.indexrelid),'[]') from pg_index i join rels r on r.oid=i.indrelid),
 'triggers',(select coalesce(jsonb_agg(jsonb_build_object('schema',r.nspname,'table',r.relname,'name',t.tgname,'definition',pg_get_triggerdef(t.oid)) order by r.nspname,r.relname,t.tgname),'[]') from pg_trigger t join rels r on r.oid=t.tgrelid where not t.tgisinternal),
 'catalogDependencies',(select coalesce(jsonb_agg(to_jsonb(d) order by d.source,d.target,d.deptype),'[]') from deps d)
));
rollback;
CATALOG
}
catalog_review > "$RELEASE_REVIEW_DIR/fresh-crm-authorization-review.json"
PGPORT="$FRESH_CI_AUTH_PORT" PGDATABASE=portal_auth_ci catalog_review > "$RELEASE_REVIEW_DIR/fresh-auth-authorization-review.json"

# Restore actual synthetic backups in new databases inside the disposable
# clusters. The backup bytes are never included in uploaded review artifacts.
bash scripts/portal/verify-fresh-restore.sh "$crm" "$auth"
restore_catalogs=$(mktemp -d)
PGDATABASE=portal_restore_ci catalog_review > "$restore_catalogs/crm.json"
PGPORT="$FRESH_CI_AUTH_PORT" PGDATABASE=portal_auth_restore_ci catalog_review > "$restore_catalogs/auth.json"
node --test scripts/portal/test-compare-restore-catalogs.mjs
RESTORE_CATALOGS="$restore_catalogs" node scripts/portal/compare-restore-catalogs.mjs
rm -rf "$restore_catalogs"

# Exercise the verified source metadata differences on the restored clone,
# AFTER exact restore parity. The SQL rolls back all stricter fixture DDL
# and business writes. The original CRM/Auth fixtures remain untouched.
PGDATABASE=portal_restore_ci pg -f docs/portal/tests/assert-restored-crm-source-parity.sql
[[ "$(PGDATABASE=portal_restore_ci pg -Atc "select to_regtype('public.app_role') is null and not exists(select 1 from bito_portal_private.settings where enabled) and not exists(select 1 from public.biedingen where bedrag=532345)")" == t ]]
node --input-type=module <<'PARITY'
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
assert.match(process.env.GITHUB_SHA,/^[a-f0-9]{40}$/);
writeFileSync('portal-ci-artifacts/v1-release/crm-source-parity-evidence.json',JSON.stringify({
 checkout:process.env.GITHUB_SHA,scope:'partial source-schema parity on restored synthetic CRM, not a full provider replica',
 database:'portal_restore_ci',nativeEnums:3,requiredFields:15,removedFixtureLabels:6,
 additionalWriteDefaults:true,typedMediaAndConfidentiality:true,scopedActor:true,bidReplayAndFollowup:true,noDelivery:true,rollbackVerified:true,releaseApproved:false
},null,2)+'\n');
PARITY

# Package the same 26 already rehearsed candidate fragments in dependency order.
# Text review files have no automatic migration location. F is the reviewed
# authorization inventory, not generated CREATE ROLE/GRANT SQL.
node --input-type=module <<'PACKAGE'
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
const dir=process.env.RELEASE_REVIEW_DIR;
const hash=x=>createHash('sha256').update(x).digest('hex');
const read=async n=>JSON.parse(await readFile(join(dir,n),'utf8'));
const manifest=await read('fresh-candidate-manifest.json');
const physical=await read('fresh-physical-evidence.json');
const checkout=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.equal(checkout,process.env.GITHUB_SHA);
assert.equal(physical.commit,checkout);
assert.equal(manifest.files.length,26);
const crm=await read('fresh-crm-authorization-review.json');
const auth=await read('fresh-auth-authorization-review.json');
assert.equal(crm.database,'portal_ci');
assert.equal(auth.database,'portal_auth_ci');
for(const c of [crm,auth]) assert.equal(c.readOnly,'on');
assert.equal(crm.relations.filter(t=>t.schema==='bito_portal_private').length,46);
assert.equal(auth.relations.filter(t=>t.schema==='bito_portal_private').length,0);
assert.ok(crm.functions.length>0&&crm.policies.length>0&&crm.constraints.length>0&&crm.triggers.length>0&&crm.catalogDependencies.length>0);
assert.equal(physical.roles.length,22);
for(const expected of physical.roles){
 const target=expected.kind==='session'?auth:crm;
 const other=expected.kind==='session'?crm:auth;
 const role=target.roles.find(r=>r.name===expected.role);
 assert.ok(role?.login&&!role.superuser&&!role.inherit&&!role.bypassRls&&!role.createRole&&!role.createDb&&!role.replication,expected.role);
 assert.ok(!other.roles.some(r=>r.name===expected.role),expected.role+' cross-target role');
 assert.ok(!target.memberships.some(m=>m.member===expected.role),expected.role+' membership');
}
const defs=[
 ['A','private-foundation',0,1,'disabled schema and accounts'],
 ['B','publication-legal',1,3,'seller authority and legal evidence'],
 ['C','media',3,4,'publication media'],
 ['D','commercial-support',4,6,'commercial transactions and runtime support tables'],
 ['E','ordered-runtime',6,26,'twenty ordered fresh runtime fragments']
];
const packages=[];
for(const [id,name,start,end,purpose] of defs){
 const entries=manifest.files.slice(start,end);
 const bodies=[];
 for(const entry of entries){
  assert.match(entry.name,/^[a-z0-9-]+\.sql$/);
  const bytes=await readFile(join('docs/portal/migration-candidates',entry.name));
  assert.equal(hash(bytes),entry.sha256);
  assert.equal(bytes.length,entry.bytes);
  bodies.push('-- Source: '+entry.name+' SHA256 '+entry.sha256+'\n'+bytes.toString('utf8').trimEnd()+'\n');
 }
 const file=id+'-'+name+'.sql.txt';
 const content='-- REVIEW ONLY; not an approved migration; no runtime rights or activation.\n\\quit\n\n'+bodies.join('\n');
 await writeFile(join(dir,file),content);
 packages.push({id,purpose,file,sha256:hash(content),sources:entries.map(e=>e.name)});
}
assert.deepEqual(packages.flatMap(p=>p.sources),manifest.files.map(e=>e.name));
const fFiles=['fresh-crm-authorization-review.json','fresh-auth-authorization-review.json','fresh-physical-evidence.json'];
const artifacts=[];
for(const name of fFiles){const bytes=await readFile(join(dir,name));artifacts.push({file:name,sha256:hash(bytes),bytes:bytes.length});}
packages.push({id:'F',purpose:'authorization and separate provider review; no deployable grants or credentials',artifacts,physicalRoleCount:22});
const report={format:1,scope:'review-only, not formal migrations',checkout,runId:process.env.GITHUB_RUN_ID,decision:'NO-GO',releaseApproved:false,packages,excluded:manifest.excludedReplacementOnly,limitations:['catalog is synthetic, not a complete replica of existing CRM','pg_depend does not fully trace PL/pgSQL and dynamic SQL','test roles must not be copied as production roles','formal migration identifiers, actual replica verification, hosting, legal approval and pilot remain open']};
await writeFile(join(dir,'migration-packages-A-F-review.json'),JSON.stringify(report,null,2)+'\n');
console.log('PASS: six review packages; exact candidate hashes, actual disposable catalog and 22 separate physical login roles; NO-GO');
PACKAGE
echo 'PASS: fresh candidate committed only in disposable CRM container; independent auth container and limited physical logins'
