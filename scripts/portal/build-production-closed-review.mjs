// Builds a review-only, rollback-ending production-shaped SQL candidate.
// No database connection, credentials, deployment or commit is possible here.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const out=resolve(root,'portal-ci-artifacts/v1-release');
const validatedCommit='94ea86f2f1124ddeabbbb04d82690dfe839efc5f';
const validatedRun=47807336816;
const pinned=[
 [
  "01-private-foundation.sql",
  "6f86749a6584d9d780c939099b647b4079ab7b18"
 ],
 [
  "02-publication-authority.sql",
  "defc7c876e06390d9a7f1f12001ea4a8b606c084"
 ],
 [
  "03-legal-evidence.sql",
  "b3172432e9bf0571d9ea5e0ea99ddbfb36611b03"
 ],
 [
  "04-publication-media.sql",
  "25fb54b78971c3bd3aebbecf75421b446361ecbb"
 ],
 [
  "05-commercial-transactions.sql",
  "2884878cb423a301a5e93a8dc94f695b5db6eaa7"
 ],
 [
  "06-runtime-support.sql",
  "01d31e5090913a59c342aaa5cdaac2826e32390c"
 ],
 [
  "07a-fresh-guards.sql",
  "584ab369de35aa92588f591b537be43021a46c3e"
 ],
 [
  "07b-fresh-media-evidence-guards.sql",
  "50898760f36a80253755fdf7b4e3a388adffd26e"
 ],
 [
  "07c-fresh-mandate-guards.sql",
  "4fe405aee0e1da0ed094d1c46b495345f85f0d88"
 ],
 [
  "07d-fresh-legal-release-guards.sql",
  "9179ee692b8121f808594d6528799676872be48d"
 ],
 [
  "07e-fresh-account-offer-runtime.sql",
  "6485752afad6fdfc09de284a25f4cc0ccc814f91"
 ],
 [
  "07f-fresh-terms-transaction.sql",
  "6ce9c25fe8f3f99a4922ad00d62f36f2b7e0d982"
 ],
 [
  "07g-fresh-commercial-runtime.sql",
  "ddac81b81de0ca91f788e2b0a741c5b19854ed49"
 ],
 [
  "07h-fresh-followup.sql",
  "f731088d70dad67a0703e5831742b56540f48952"
 ],
 [
  "07i-fresh-brochure-runtime.sql",
  "4b955601b4796e0eff8eca9b93ebe174b9e404dc"
 ],
 [
  "07j-fresh-publication-commands.sql",
  "960c640e0e9df3c01e2db82517eb79020555d7c2"
 ],
 [
  "07k-fresh-account-lifecycle.sql",
  "7f86df490a8ad36c56f51780ae0872bad98e9407"
 ],
 [
  "07l-fresh-account-approval.sql",
  "771da22c5188aed15e35ed4f75165032f7875883"
 ],
 [
  "07m-fresh-account-corrections.sql",
  "aea9cae00e62a72b192ca54d355c6567e3ba7557"
 ],
 [
  "07n-fresh-runtime-support.sql",
  "8e2b83ee7ef3af1db83a81ec44aca70d7ed7ae47"
 ],
 [
  "07o-fresh-legal-admin.sql",
  "690e89bcbaf6a6b0f08c1a32d9e9dfb41431d157"
 ],
 [
  "07p-fresh-mandate-runtime.sql",
  "0d2980705e746fbcfb54f17438cf0c94c18abe6a"
 ],
 [
  "07q-fresh-mandate-media.sql",
  "bfa6a37a025b7feb2254f0241f7dc940fca10f64"
 ],
 [
  "07r-fresh-media-preparation.sql",
  "c10ea35a39a7fe3d394f36b744bfb7419068fd32"
 ],
 [
  "07s-fresh-history-runtime.sql",
  "f63d4aafb7409a9617f910446ee049bf96e93612"
 ],
 [
  "07t-fresh-internal-workspace.sql",
  "e2f35766ea0d3f878af1d1bb5589d5d6a38b8182"
 ]
];
const sha=s=>createHash('sha256').update(s).digest('hex');
async function checked(path,expected){
 const buf=await readFile(resolve(root,path));
 const blob=createHash('sha1').update('blob '+buf.length+'\0').update(buf).digest('hex');
 if(blob!==expected)throw Error('Source changed since accepted rehearsal: '+path);
 return buf.toString('utf8');
}
for(const [path,blob] of [["scripts/portal/assemble-closed-acl.mjs","cadba9ed54b9d4c152f85e54512abc08636a19d7"],["scripts/portal/extract-fresh-acl-review.mjs","a955f0d24308dbebe691ef5f76e496aa1e02d7ad"],["docs/portal/tests/install-fresh-closed-transport.sql","0d66a9a658a7c0eeecb430d3fc9a7fad59bdd8de"],["docs/portal/tests/production-activation.review.sql","2186999cfc849c24f7d040dfa885152fefe97721"]])await checked(path,blob);
const sources=await Promise.all(pinned.map(([name,blob])=>checked('docs/portal/migration-candidates/'+name,blob)));
const {productionAclParts,productionTransport,productionActivation}=await import('./assemble-closed-acl.mjs');
const structural=await checked('docs/portal/production-crm-preflight.sql','17ff458485112df7da1c900202cc7db236bf03c1');
const roles=await checked('docs/portal/production-role-prerequisites.sql','e883dd36162b496215f2fc7b159cf23ba6c66237');
const auth=await checked('docs/portal/production-managed-auth-preflight.sql','47afbfb0ed20d70062f1d48015ff3a356e718c35');
const acl=await checked('docs/portal/closed-crm-acl-preflight.sql','3797bacebf9c1ac5e217f65609528799dca21230');
function query(s){return s.replace(/^--[^\n]*\n/gm,'').trim();}
function productionGuard(s){
 const old="current_database()<>'portal_ci'";
 if(s.split(old).length!==2)throw Error('Unexpected disposable guard');
 return s.replace(old,()=> "current_database()<>'postgres' or not exists(select 1 from pg_roles where rolname=current_user and not rolsuper and rolcreaterole and rolbypassrls)");
}
const finalAcl=acl.replace('WITH expected(role,signature) AS (VALUES\n',()=> "WITH expected(role,signature) AS (VALUES\n ('bito_portal_production_gate','bito_portal_private.runtime_production_activation(text)'),\n");
if(finalAcl===acl)throw Error('Gate ACL missing');
const sql=[
'-- REVIEW ONLY. NO INSTALLATION AUTHORIZATION. DO NOT EXECUTE WITHOUT SEPARATE APPROVAL.',
'-- Exact intended target: Supabase vyjocdlwfxrblusfngfq; SQL alone cannot prove provider project identity.',
'-- Reviewed source '+validatedCommit+' / CI '+validatedRun,
'-- This candidate always rolls back; a commit-mode package requires a separate review.',
'\\set ON_ERROR_STOP on',
'begin;',
"set local lock_timeout='3s';",
"set local statement_timeout='30s';",
"set local createrole_self_grant='set,inherit';",
'create temp table connect_structural_before on commit drop as '+query(structural),
'create temp table connect_roles_before on commit drop as '+query(roles),
'create temp table connect_auth_before on commit drop as '+query(auth),
`do $preflight$
begin
 if current_database()<>'postgres' or current_user<>'postgres' or session_user<>'postgres'
 or current_setting('server_version_num')::integer not between 170000 and 179999
 or not exists(select 1 from connect_structural_before where structural_preflight_pass and not release_approved)
 or not exists(select 1 from connect_roles_before where role_prerequisites_pass and not release_approved)
 or not exists(select 1 from connect_auth_before where static_facade_prerequisites_pass and not release_approved)
 or exists(select 1 from pg_roles where left(rolname::text,12)='bito_portal_' or left(rolname::text,length('bito_connect_exec_'))='bito_connect_exec_' or rolname like 'portal_ci_fresh_%')
 then raise exception 'Production-shaped preflight failed';end if;
end $preflight$;`,
...sources,...productionAclParts,productionGuard(productionTransport),productionGuard(productionActivation),
'create temp table connect_acl_after on commit drop as '+query(finalAcl),
`do $postflight$
declare t record; populated boolean;
begin
 if not exists(select 1 from connect_acl_after where closed_acl_pass and expected_roles=22 and expected_grants=48 and not release_approved)
 or (select count(*) from pg_class where relnamespace='bito_portal_private'::regnamespace and relkind='r')<>46
 or (select count(*) from pg_roles where left(rolname::text,length('bito_connect_exec_'))='bito_connect_exec_')<>23
 or exists(select 1 from pg_roles where left(rolname::text,length('bito_connect_exec_'))='bito_connect_exec_' and (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb or rolreplication))
 or (select count(*) from bito_portal_private.settings)<>1
 or exists(select 1 from bito_portal_private.settings where enabled or external_issuer is not null)
 then raise exception 'Closed installation assertion failed';end if;
 for t in select relname from pg_class where relnamespace='bito_portal_private'::regnamespace and relkind='r' and relname<>'settings' loop
  execute format('select exists(select 1 from bito_portal_private.%I)',t.relname) into populated;
  if populated then raise exception 'Unexpected seed records: %',t.relname;end if;
 end loop;
end $postflight$;
select 'PASS: closed installation assertions; rollback required' as result;
rollback;`
].join('\n\n')+'\n';
if(!sql.endsWith('rollback;\n')||/^\s*commit\s*;/im.test(sql)||/^\s*alter role .*\blogin\b/im.test(sql)||/current_database\(\)<>'portal_ci'/.test(sql))throw Error('Unexpected execution or fixture control');
await mkdir(out,{recursive:true});
await writeFile(resolve(out,'production-closed-rollback-review.sql'),sql);
await writeFile(resolve(out,'production-closed-rollback-manifest.json'),JSON.stringify({validatedCommit,validatedRun,targetProject:'vyjocdlwfxrblusfngfq',candidateCount:26,transportRoles:22,executors:23,expectedExecuteGrants:48,privateTables:46,sha256:sha(sql),executionMode:'rollback-only review',releaseApproved:false,productionExecuted:false},null,2)+'\n');
console.log('PASS: exact-source production-shaped rollback-only review assembled; no database connection');
