import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const env=process.env;
if(env.GITHUB_ACTIONS!=='true'||env.PGHOST!=='127.0.0.1'||env.PGDATABASE!=='portal_ci'||env.PGUSER!=='postgres'||env.PGPASSWORD!=='disposable_ci_only'||!/^\d+$/.test(env.PGPORT??'')||['PGSERVICE','PGSERVICEFILE','PGHOSTADDR','PGOPTIONS'].some(k=>env[k]))throw Error('Requires disposable localhost CI database only');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const base=resolve(root,'docs/portal/tests'),out=resolve(root,'portal-ci-artifacts/v1-release');
const {productionAclParts,productionTransport,productionActivation,activationTests}=await import('./assemble-closed-acl.mjs');
// Exact fixture-only ranges from the existing accepted synthetic rehearsal.
// Never export these CRM fixture declarations as part of the migration.
const harness=await readFile(resolve(base,'assert-migration-candidates.sql'));
const gitBlob=createHash('sha1').update('blob '+harness.length+'\0').update(harness).digest('hex');
if(gitBlob!=='efb07ae6b7efca83582353f7338527c654c1f4ca')throw Error('Re-review CRM fixture spans');
const lines=harness.toString('utf8').split('\n');
const span=(a,b)=>lines.slice(a-1,b).join('\n');
const existingBid=await readFile(resolve(root,'supabase/migrations/20261116083421_biedboek_append_only_audit_events.sql'),'utf8');
const existingNotification=await readFile(resolve(root,'supabase/migrations/20260818032222_notification_engine_foundation.sql'),'utf8');
const fixture=[span(14,14),span(137,140),span(188,188),span(313,314),span(319,339),existingBid,span(341,390),span(397,398),existingNotification,span(531,876),
 'alter table public.taken enable row level security; alter table public.biedingen enable row level security; alter table public.user_roles enable row level security;'].join('\n');
const manifest=JSON.parse(await readFile(resolve(out,'fresh-candidate-manifest.json'),'utf8'));
if(manifest.count!==26||manifest.files?.length!==26||new Set(manifest.files.map(f=>f.name)).size!==26)throw Error('Unexpected migration manifest');
const sha=s=>createHash('sha256').update(s).digest('hex');
const chunks=[];
for(const f of manifest.files){
 if(!/^[a-z0-9-]+\.sql$/.test(f.name))throw Error('Invalid candidate path');
 const body=await readFile(resolve(root,'docs/portal/migration-candidates',f.name),'utf8');
 if(sha(body)!==f.sha256||Buffer.byteLength(body)!==f.bytes)throw Error('Candidate manifest changed');
 chunks.push(body);
}
// No \\quit is removed from either review artifact: the same pinned source
// fragments are assembled independently in memory for this CI-only transaction.
const aclCheck=await readFile(resolve(root,'docs/portal/closed-crm-acl-preflight.sql'),'utf8');
const gateEntry=" ('bito_portal_production_gate','bito_portal_private.runtime_production_activation(text)'),";
const expectedMarker="WITH expected(role,signature) AS (VALUES\n";
if(aclCheck.split(expectedMarker).length!==2)throw Error('Unexpected ACL inventory marker');
const finalAcl=aclCheck.replace(expectedMarker,expectedMarker+gateEntry+'\n');
const sql=[
String.raw`\set ON_ERROR_STOP on
begin;
do $guard$
begin
 if current_database()<>'portal_ci' or current_user<>'postgres'
 or current_setting('server_version_num')::integer not between 170000 and 179999
 or to_regnamespace('bito_portal_private') is not null or to_regclass('public.taken') is not null
 or to_regclass('auth.sessions') is not null
 or not exists(select 1 from public.objecten where id='00000000-0000-4000-8000-000000000010' and label='synthetic')
 or exists(select 1 from pg_roles where left(rolname::text,12)='bito_portal_' or rolname like 'portal_ci_fresh_%' or left(rolname::text,length('bito_connect_exec_'))='bito_connect_exec_')
 then raise exception 'Not the disposable CRM fixture';end if;
end $guard$;
`,
fixture,
String.raw`
-- Only synthetic CRM rows are fingerprinted. No source rows are emitted.
create function pg_temp.crm_data_digest() returns text language plpgsql set search_path='' as $digest$
declare t record; d text; acc jsonb:='{}';
begin
 for t in select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname in ('public','auth') and c.relkind='r' order by n.nspname,c.relname loop
  execute format('select md5(coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text),''[]''::jsonb)::text) from %I.%I x',t.nspname,t.relname) into d;
  acc:=acc||jsonb_build_object(t.nspname||'.'||t.relname,d);
 end loop;
 return md5(acc::text);
end $digest$;
create function pg_temp.crm_catalog_digest() returns text language sql stable set search_path='' as $digest$
 select md5(jsonb_build_object(
 'tables',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relacl::text,pg_get_userbyid(c.relowner)) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','auth')),
 'columns',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attacl::text,pg_get_expr(d.adbin,d.adrelid)) order by n.nspname,c.relname,a.attnum) from pg_class c join pg_namespace n on n.oid=c.relnamespace join pg_attribute a on a.attrelid=c.oid left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum where n.nspname in ('public','auth') and a.attnum>0 and not a.attisdropped),
 'constraints',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,k.conname,pg_get_constraintdef(k.oid)) order by n.nspname,c.relname,k.conname) from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','auth')),
 'triggers',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by n.nspname,c.relname,t.tgname) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','auth')),
 'policies',(select jsonb_agg(to_jsonb(p) order by p.schemaname,p.tablename,p.policyname) from pg_policies p where p.schemaname in ('public','auth')),
 'indexes',(select jsonb_agg(to_jsonb(i) order by i.schemaname,i.tablename,i.indexname) from pg_indexes i where i.schemaname in ('public','auth')),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),pg_get_functiondef(p.oid),p.proacl::text,pg_get_userbyid(p.proowner)) order by n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','auth') and p.prokind='f'),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,nspacl::text,pg_get_userbyid(nspowner)) order by nspname) from pg_namespace where nspname in ('public','auth')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolcanlogin,rolinherit,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolreplication) order by rolname) from pg_roles)
 )::text)
$digest$;
create temp table closed_install_baseline on commit drop as select pg_temp.crm_data_digest() data_hash,pg_temp.crm_catalog_digest() catalog_hash;
savepoint before_connect_install;
`,
...chunks,...productionAclParts,productionTransport,
'create temp table closed_install_acl on commit drop as\n'+aclCheck.slice(aclCheck.indexOf('WITH expected')).trimEnd(),
String.raw`
do $closed$
declare t record; populated boolean;
begin
 if not exists(select 1 from closed_install_acl where closed_acl_pass and not release_approved) then raise exception 'Closed installation privileges mismatch';end if;
 if (select count(*) from pg_class where relnamespace='bito_portal_private'::regnamespace and relkind='r')<>46 then raise exception 'Closed installation table count';end if;
 if (select count(*) from bito_portal_private.settings)<>1 or exists(select 1 from bito_portal_private.settings where enabled or external_issuer is not null) then raise exception 'Implicit activation';end if;
 for t in select relname from pg_class where relnamespace='bito_portal_private'::regnamespace and relkind='r' and relname<>'settings' loop
  execute format('select exists(select 1 from bito_portal_private.%I)',t.relname) into populated;
  if populated then raise exception 'Unexpected seed records: %',t.relname;end if;
 end loop;
 if pg_temp.crm_data_digest() is distinct from (select data_hash from closed_install_baseline) then raise exception 'Installation changed CRM records';end if;
end $closed$;
select 'PASS: combined fresh closed schema and ACL install, no seeded accounts/publications/evidence or CRM changes' as result;
`,productionActivation,activationTests,
'create temp table final_closed_install_acl on commit drop as\n'+finalAcl.slice(finalAcl.indexOf('WITH expected')).trimEnd(),
String.raw`
do $final_acl$
begin
 if not exists(select 1 from final_closed_install_acl where closed_acl_pass and expected_roles=22 and expected_grants=48 and not release_approved) then raise exception 'Final production role inventory mismatch';end if;
 if exists(select 1 from pg_roles where rolname like 'portal_ci_fresh_%') then raise exception 'Fixture roles survived';end if;
 if (select count(*) from pg_roles where left(rolname::text,length('bito_connect_exec_'))='bito_connect_exec_')<>23
 or exists(select 1 from pg_roles where left(rolname::text,length('bito_connect_exec_'))='bito_connect_exec_' and (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb or rolreplication))
 then raise exception 'Executor inventory mismatch';end if;
end $final_acl$;
select 'PASS: final closed production-named roles without fixture ingress' as result;
rollback to savepoint before_connect_install;
do $restored$
begin
 if to_regnamespace('bito_portal_private') is not null
 or exists(select 1 from pg_roles where left(rolname::text,12)='bito_portal_' or rolname like 'portal_ci_fresh_%' or left(rolname::text,length('bito_connect_exec_'))='bito_connect_exec_')
 or pg_temp.crm_data_digest() is distinct from (select data_hash from closed_install_baseline)
 or pg_temp.crm_catalog_digest() is distinct from (select catalog_hash from closed_install_baseline)
 then raise exception 'CRM recovery fingerprint mismatch';end if;
end $restored$;
rollback;
select 'PASS: closed installation rollback restored CRM data, catalog, grants, triggers, policies and roles' as result;
`].join('\n');
function run(input,pgEnv=env){
 const child=spawnSync('psql',['-X','-v','ON_ERROR_STOP=1'],{cwd:root,env:pgEnv,input,encoding:'utf8',maxBuffer:16*1024*1024});
 if(child.error)throw child.error;
 process.stdout.write(child.stdout??'');process.stderr.write(child.stderr??'');
 if(child.status!==0)throw Error('Closed installation rehearsal command failed');
 return child.stdout??'';
}
const pass='PASS: closed installation rollback restored CRM data, catalog, grants, triggers, policies and roles';
if(!run(sql).includes(pass))throw Error('Missing recovery result');
// Separate authenticated bootstrap connection on this disposable CI service
// only. The transaction demotes the actual installer to a non-superuser
// and restores its privileges on rollback, even if a statement fails.
const bootstrap='portal_ci_connect_bootstrap';
run("do $guard$ begin if current_database()<>'portal_ci' or current_user<>'postgres' or not exists(select 1 from pg_roles where rolname=current_user and rolsuper) or exists(select 1 from pg_roles where rolname in ('portal_ci_connect_bootstrap','portal_ci_managed_auth_owner') or left(rolname::text,12)='bito_portal_' or left(rolname::text,length('bito_connect_exec_'))='bito_connect_exec_') or to_regnamespace('bito_portal_private') is not null then raise exception 'Unexpected managed rehearsal bootstrap';end if;end $guard$;\ncreate role portal_ci_connect_bootstrap login superuser password 'disposable_ci_only';");
try{
 const before='begin;\ndo $guardawait mkdir(out,{recursive:true});
await writeFile(resolve(out,'closed-install-rehearsal.json'),JSON.stringify({result:'pass',scope:'disposable CI rollback only',candidateCount:26,crmRecordsChanged:false,portalSeedRecords:0,transportRoles:22,executors:23,fixtureIngressRoles:0,activation:false,rollbackFingerprintMatch:true,managedNonSuperuserInstallerPassed:true,providerAuthOwnerSeparate:true,releaseApproved:false,limitations:'Does not establish backup/PITR restoration, production ACL parity or post-commit recovery.'},null,2)+'\n');
;
 const after='-- Only synthetic CRM rows are fingerprinted.';
 if(sql.split(before).length!==2||sql.split(after).length!==2)throw Error('Unexpected managed rehearsal insertion points');
 const managed=sql.replace(before,'begin;\nset local role postgres;\ndo $guardawait mkdir(out,{recursive:true});
await writeFile(resolve(out,'closed-install-rehearsal.json'),JSON.stringify({result:'pass',scope:'disposable CI rollback only',candidateCount:26,crmRecordsChanged:false,portalSeedRecords:0,transportRoles:22,executors:23,fixtureIngressRoles:0,activation:false,rollbackFingerprintMatch:true,releaseApproved:false,limitations:'Does not establish backup/PITR restoration, production ACL parity or post-commit recovery.'},null,2)+'\n');
).replace(after,[
  'reset role;',
  'create role portal_ci_managed_auth_owner nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;',
  'alter table auth.sessions owner to portal_ci_managed_auth_owner;',
  'alter schema auth owner to portal_ci_managed_auth_owner;',
  'grant usage on schema auth to postgres;',
  'grant select on auth.sessions to postgres;',
  'alter role postgres nosuperuser createrole bypassrls;',
  'set local session authorization postgres;',
  "set local createrole_self_grant = 'set,inherit';",
  'do $managed$ begin',
  "if current_user<>'postgres' or session_user<>'postgres' or not exists(select 1 from pg_roles where rolname=current_user and not rolsuper and rolcreaterole and rolbypassrls)",
  "or pg_has_role(current_user,'portal_ci_managed_auth_owner','USAGE') or has_schema_privilege(current_user,'auth','USAGE WITH GRANT OPTION') or has_table_privilege(current_user,'auth.sessions','SELECT WITH GRANT OPTION')",
  "or not has_schema_privilege(current_user,'auth','USAGE') or not has_table_privilege(current_user,'auth.sessions','SELECT')",
  "then raise exception 'Managed installer boundary not reproduced';end if;end $managed$;",
  "select 'PASS: non-superuser installer and provider-owned auth session boundary' as result;",
  after
 ].join('\n'));
 const result=run(managed,{...env,PGUSER:bootstrap});
 if(!result.includes(pass)||!result.includes('PASS: non-superuser installer and provider-owned auth session boundary'))throw Error('Managed installation or rollback not verified');
}finally{
 // The managed transaction must have restored the original CI installer
 // and removed all temporary roles/schema before the bootstrap is removed.
 run("do $cleanup$ begin if current_database()<>'portal_ci' or current_user<>'postgres' or not exists(select 1 from pg_roles where rolname=current_user and rolsuper) or exists(select 1 from pg_roles where rolname='portal_ci_managed_auth_owner' or left(rolname::text,12)='bito_portal_' or left(rolname::text,length('bito_connect_exec_'))='bito_connect_exec_') or to_regnamespace('bito_portal_private') is not null then raise exception 'Managed installer rollback incomplete';end if;end $cleanup$;\ndrop role portal_ci_connect_bootstrap;");
}
console.log('PASS: same complete closed install with managed non-superuser installer and transactional self-grants');
await mkdir(out,{recursive:true});
await writeFile(resolve(out,'closed-install-rehearsal.json'),JSON.stringify({result:'pass',scope:'disposable CI rollback only',candidateCount:26,crmRecordsChanged:false,portalSeedRecords:0,transportRoles:22,executors:23,fixtureIngressRoles:0,activation:false,rollbackFingerprintMatch:true,releaseApproved:false,limitations:'Does not establish backup/PITR restoration, production ACL parity or post-commit recovery.'},null,2)+'\n');
