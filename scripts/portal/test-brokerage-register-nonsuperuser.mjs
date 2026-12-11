import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const env=process.env;
assert.equal(env.PGHOST,'127.0.0.1');
assert.equal(env.PGDATABASE,'postgres');
assert.equal(env.PGUSER,'postgres');
assert.equal(env.PGPASSWORD,'disposable_installer_ci_only');
assert.equal(env.BROKERAGE_ISOLATED_CI,'1');
assert.match(env.PGPORT??'',/^\d+$/);
const run=(sql)=>execFileSync('psql',['-X','-v','ON_ERROR_STOP=1','-At'],{input:sql,encoding:'utf8',env,maxBuffer:4*1024*1024});
const read=p=>fs.readFileSync('scripts/portal/'+p,'utf8');
assert.equal(run("select current_database()||':'||current_user||':'||session_user||':'||rolsuper||':'||rolcreaterole||':'||rolbypassrls from pg_roles where rolname=current_user;").trim(),'postgres:postgres:postgres:false:true:true');
assert.equal(run("select to_regnamespace('bito_portal_private') is null and to_regclass('public.objecten') is null and exists(select 1 from pg_roles where rolname='brokerage_ci_root' and rolsuper);").trim(),'t');
const fixture=read('test-brokerage-register-fixture.sql');
const end=fixture.indexOf('end $guard$;');assert.ok(end>0);
run(fixture.slice(end+'end $guard$;'.length)+`
create table bito_portal_private.settings(enabled boolean, external_issuer text);
insert into bito_portal_private.settings values(false,null);
create table bito_portal_private.accounts(id uuid primary key);
create table bito_portal_private.pilot_legal_evidence(id uuid primary key);
do $fixture$ begin
 for i in 1..45 loop execute format('create table bito_portal_private.review_fixture_%s(id uuid primary key)',i);end loop;
end $fixture$;
create role bito_portal_v2_account login noinherit;
create role bito_portal_v2_budget login noinherit;
create role bito_portal_v2_followup login noinherit;
create role bito_portal_v2_history login noinherit;
create role bito_portal_v2_legal login noinherit;
create role bito_portal_v2_mandate login noinherit;
create role bito_portal_v2_publication login noinherit;
`);
const policy=run("select md5(string_agg(to_jsonb(p)::text,E'\\n' order by tablename,policyname)) from pg_policies p where schemaname='public' and tablename in ('objecten','relaties','deals','biedingen','user_roles');").trim();
const acl=run("select md5(string_agg(c.relname||':'||coalesce(c.relacl::text,'NULL')||':'||coalesce((select string_agg(a.attname||':'||a.attacl::text,',' order by a.attname) from pg_attribute a where a.attrelid=c.oid and a.attacl is not null),'NONE'),E'\\n' order by c.relname)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('objecten','relaties','deals','biedingen','user_roles');").trim();
assert.match(policy,/^[a-f0-9]{32}$/);assert.match(acl,/^[a-f0-9]{32}$/);
const adapted=s=>{assert.ok(s.includes('a7e470ab5a3ef0d05c86ed06363ad9a0'));assert.ok(s.includes('e7048e608aecf50f5de67f36f8513a40'));return s.replaceAll('a7e470ab5a3ef0d05c86ed06363ad9a0',policy).replaceAll('e7048e608aecf50f5de67f36f8513a40',acl);};
const original=read('review-brokerage-register-live-rollback.sql');
const post=read('review-brokerage-register-live-postcheck.sql');
console.log(run(adapted(post)));
let rehearsal;
try{rehearsal=run(adapted(original));assert.match(rehearsal,/BROKERAGE_CLOSED_REHEARSAL_PASS/);assert.match(rehearsal,/ROLLBACK\s*$/);console.log(rehearsal);}
catch(e){const afterFailure=run(adapted(post));assert.match(afterFailure,/BROKERAGE_ROLLBACK_VERIFIED/);console.log('BROKERAGE_FAILED_REHEARSAL_ROLLBACK_VERIFIED',afterFailure);throw e;}
const result=run(adapted(post));assert.match(result,/BROKERAGE_ROLLBACK_VERIFIED/);console.log(result);
console.log('BROKERAGE_NON_SUPERUSER_INSTALL_ROLLBACK_PASS');

// This commit is permitted only in the isolated localhost CI service above.
// The exact validated transaction body is unchanged; only synthetic catalogue hashes differ.
const committed=run(adapted(read('review-brokerage-register-live-install.sql')));
assert.match(committed,/COMMIT\nBROKERAGE_CLOSED_INSTALL_COMMITTED\s*$/);console.log(committed);
// The installed check contains only the existing policy fingerprint, not original ACL
// fingerprint, because the new executor column grants are expected after install.
const installed=read('review-brokerage-register-live-install-postcheck.sql');
assert.ok(installed.includes('a7e470ab5a3ef0d05c86ed06363ad9a0'));
const installedCheck=run(installed.replaceAll('a7e470ab5a3ef0d05c86ed06363ad9a0',policy));
assert.match(installedCheck,/BROKERAGE_CLOSED_INSTALL_VERIFIED/);console.log(installedCheck);
console.log('BROKERAGE_NON_SUPERUSER_COMMITTED_INSTALL_PASS');

const hardening=read('review-brokerage-register-draft-only-rollback.sql').replaceAll('a7e470ab5a3ef0d05c86ed06363ad9a0',policy);
const snapshot=()=>run("select md5(prosrc||coalesce(proacl::text,'')) from pg_proc where oid='bito_portal_private.review_brokerage_append(uuid,uuid,uuid,uuid,text,integer,jsonb)'::regprocedure; select rolname||':'||rolcanlogin||':'||rolconnlimit||':'||coalesce(rolvaliduntil::text,'NULL') from pg_roles where rolname in ('bito_portal_brokerage_read','bito_portal_brokerage_write') order by rolname;");
const beforeHardening=snapshot();
assert.match(hardening,/ROLLBACK;\s*$/);
const marker="SELECT 'BROKERAGE_DRAFT_ONLY_REHEARSAL_PASS' AS result;";
assert.ok(hardening.includes(marker));
const rehearsalHardening=hardening.replace(marker,"SAVEPOINT fixture_only;\n"+read('test-brokerage-register-draft-only.sql')+"\nROLLBACK TO SAVEPOINT fixture_only;\n"+marker);
try{
 const output=run(rehearsalHardening);
 assert.match(output,/BROKERAGE_DIRECT_TRANSPORT_DRAFT_ONLY_PASS/);
 assert.match(output,/BROKERAGE_DRAFT_ONLY_REHEARSAL_PASS/);
 assert.match(output,/ROLLBACK\s*$/);
 console.log(output);
}finally{
 assert.equal(snapshot(),beforeHardening,'Hardening rollback changed source, ACL or role attributes');
 assert.match(run(installed.replaceAll('a7e470ab5a3ef0d05c86ed06363ad9a0',policy)),/BROKERAGE_CLOSED_INSTALL_VERIFIED/);
}
console.log('BROKERAGE_DRAFT_ONLY_NONSUPERUSER_ROLLBACK_VERIFIED');

const committedHardeningSource=read('review-brokerage-register-draft-only-install.sql');
const rollbackHardeningSource=read('review-brokerage-register-draft-only-rollback.sql');
const rollbackTail="SELECT 'BROKERAGE_DRAFT_ONLY_REHEARSAL_PASS' AS result;\nROLLBACK;\n";
const commitTail="COMMIT;\nSELECT 'BROKERAGE_DRAFT_ONLY_CLOSED_COMMITTED' AS result;\n";
assert.ok(rollbackHardeningSource.endsWith(rollbackTail));
assert.ok(committedHardeningSource.endsWith(commitTail));
assert.equal(committedHardeningSource.slice(committedHardeningSource.indexOf('BEGIN;'),-commitTail.length),rollbackHardeningSource.slice(rollbackHardeningSource.indexOf('BEGIN;'),-rollbackTail.length),'Committed transaction differs from accepted rollback transaction');
const independentHardening=read('review-brokerage-register-draft-only-install-postcheck.sql').replaceAll('a7e470ab5a3ef0d05c86ed06363ad9a0',policy);
assert.ok(independentHardening.includes('BEGIN READ ONLY;'));
const unaffected=()=>run("select md5(string_agg(p.oid::text||':'||pg_get_functiondef(p.oid)||':'||coalesce(p.proacl::text,'NULL')||':'||p.proowner::text,E'\\n' order by p.oid)) from pg_proc p where p.pronamespace='bito_portal_private'::regnamespace and p.oid<>'bito_portal_private.review_brokerage_append(uuid,uuid,uuid,uuid,text,integer,jsonb)'::regprocedure; select md5(string_agg(to_jsonb(r)::text,E'\\n' order by rolname)) from pg_roles r where (rolname like 'bito_portal_%' or rolname like 'bito_connect_exec_%') and rolname not in ('bito_portal_brokerage_read','bito_portal_brokerage_write'); select md5(string_agg(to_jsonb(m)::text,E'\\n' order by m.roleid,m.member,m.grantor)) from pg_auth_members m; select md5(string_agg(to_jsonb(p)::text,E'\\n' order by schemaname,tablename,policyname)) from pg_policies p where schemaname='bito_portal_private' or schemaname='public' and tablename in ('objecten','relaties','deals','biedingen','user_roles'); select md5(coalesce(nspacl::text,'NULL')) from pg_namespace where nspname='bito_portal_private'; select proowner::text||':'||coalesce(proacl::text,'NULL') from pg_proc where oid='bito_portal_private.review_brokerage_append(uuid,uuid,uuid,uuid,text,integer,jsonb)'::regprocedure;");
const unaffectedBefore=unaffected();
const permanent=run(committedHardeningSource.replaceAll('a7e470ab5a3ef0d05c86ed06363ad9a0',policy));
assert.match(permanent,/COMMIT\nBROKERAGE_DRAFT_ONLY_CLOSED_COMMITTED\s*$/);console.log(permanent);
assert.match(run(independentHardening),/BROKERAGE_DRAFT_ONLY_CLOSED_VERIFIED/);
assert.equal(unaffected(),unaffectedBefore,'Unrelated private functions, policies, memberships, roles, schema or append ACL changed');
const afterPermanent=snapshot();
assert.notEqual(afterPermanent,beforeHardening);
const directAfterCommit=run("BEGIN;\n"+read('test-brokerage-register-draft-only.sql')+"\nROLLBACK;");
assert.match(directAfterCommit,/BROKERAGE_DIRECT_TRANSPORT_DRAFT_ONLY_PASS/);
assert.match(directAfterCommit,/ROLLBACK\s*$/);
assert.equal(snapshot(),afterPermanent,'Fixture rollback changed committed hardening');
assert.equal(unaffected(),unaffectedBefore);
const finalCheck=run(independentHardening);
assert.match(finalCheck,/BROKERAGE_DRAFT_ONLY_CLOSED_VERIFIED/);console.log(finalCheck);
console.log('BROKERAGE_DRAFT_ONLY_NONSUPERUSER_COMMITTED_VERIFIED');
