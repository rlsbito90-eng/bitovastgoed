import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {freshStagingPortInventory} from './fresh-staging-db.mjs';
import {PRODUCTION_DB_PORTS,PRODUCTION_EXTERNAL_PORTS,ACTIVATION_SQL,validateProductionDbConfigs,assertProductionQuery,runProductionCommand,createProductionDbFactories,isApprovedProductionCA} from './production-db.mjs';
const ca=readFileSync(new URL('./fixtures/supabase-root-2021-ca.pem',import.meta.url),'utf8');
const catalog=freshStagingPortInventory(),release={crmProjectRef:'a'.repeat(20),externalProjectRef:'b'.repeat(20),crmPoolerHost:'aws-0-eu-north-1.pooler.supabase.com',externalPoolerHost:'aws-1-eu-north-1.pooler.supabase.com'};
const configs=Object.fromEntries(PRODUCTION_DB_PORTS.map(k=>[k,{host:k==='session'?release.externalPoolerHost:release.crmPoolerHost,port:6543,database:'postgres',user:(k==='activation'?'bito_portal_production_gate':catalog[k].role)+'.'+(k==='session'?release.externalProjectRef:release.crmProjectRef),password:'synthetic-fixture-only-password-1234-'+k,ca}]));
test('twelve exact unique ports, transaction pooler TLS and independent identity store',()=>{
 assert.equal(PRODUCTION_EXTERNAL_PORTS.length,11);assert.equal(PRODUCTION_DB_PORTS.length,12);
 assert.deepEqual(validateProductionDbConfigs(release,configs),configs);
 const {session,...missing}=configs;
 assert.throws(()=>validateProductionDbConfigs(release,{...configs,offer:{...configs.offer,user:catalog.offer.role+'.'+release.externalProjectRef}}));
 assert.throws(()=>validateProductionDbConfigs(release,{...configs,offer:{...configs.offer,host:'aws-9-eu-north-1.pooler.supabase.com'}}));
 for(const bad of [missing,{...configs,account:configs.status},{...configs,session:{...session,host:configs.status.host}},{...configs,offer:{...configs.offer,user:'postgres'}},{...configs,offer:{...configs.offer,port:5432}},{...configs,offer:{...configs.offer,ca:''}},{...configs,offer:{...configs.offer,password:configs.action.password}},{...configs,offer:{...configs.offer,ssl:false}}])assert.throws(()=>validateProductionDbConfigs(release,bad));
});
test('only exact reviewed statements for external ports',()=>{
 const issuer='https://'+release.externalProjectRef+'.supabase.co/auth/v1',offer=catalog.offer.queries[0][0];
 assert.doesNotThrow(()=>assertProductionQuery('activation',ACTIVATION_SQL,[issuer],release.externalProjectRef));
 assert.doesNotThrow(()=>assertProductionQuery('offer',offer,[issuer,'fixture','fixture@example.invalid',null,25],release.externalProjectRef));
 for(const [kind,sql,args] of [['activation',ACTIVATION_SQL,['https://'+release.crmProjectRef+'.supabase.co/auth/v1']],['activation','select 1',[]],['offer',ACTIVATION_SQL,[issuer]],['account',catalog.account.queries[0][0],['id','session']],['offer',offer+';',[]]])assert.throws(()=>assertProductionQuery(kind,sql,args,release.externalProjectRef));
});
test('role and database proof precedes command, no retry after dispatch',async()=>{
 const events=[],issuer='https://'+release.externalProjectRef+'.supabase.co/auth/v1';
 const conn={unsafe:async(s,args)=>{events.push(s);if(s.includes('current_user'))return [{current_role:'bito_portal_production_gate',login_role:'bito_portal_production_gate',db:'postgres'}];if(s===ACTIVATION_SQL){assert.deepEqual(args,[issuer]);return [{allowed:false}];}return [];}};
 const begin=async f=>{events.push('begin');return f(conn)};
 const params={kind:'activation',externalProjectRef:release.externalProjectRef,statement:ACTIVATION_SQL,values:[issuer],begin};
 assert.deepEqual(await runProductionCommand(params),{rows:[{allowed:false}]});
 assert.equal(events.length,4);assert.equal(events[3],ACTIVATION_SQL);
 events.length=0;conn.unsafe=async s=>{events.push(s);return s.includes('current_user')?[{current_role:'postgres',login_role:'postgres',db:'postgres'}]:[];};
 await assert.rejects(runProductionCommand(params));assert.equal(events.includes(ACTIVATION_SQL),false);
 events.length=0;conn.unsafe=async s=>{events.push(s);if(s===ACTIVATION_SQL)throw Error('uncertain');return s.includes('current_user')?[{current_role:'bito_portal_production_gate',login_role:'bito_portal_production_gate',db:'postgres'}]:[];};
 await assert.rejects(runProductionCommand(params));assert.equal(events.filter(x=>x===ACTIVATION_SQL).length,1);
});
test('runtime factories deny without source-approved targets, even when enabled',async()=>{
 const f=createProductionDbFactories({BITO_CONNECT_PRODUCTION_ENABLED:'true'});
 assert.throws(()=>f.createActivationDb(release));assert.throws(()=>f.createDbs(release));await f.close();
});

test('approved CA is exact, self-signed, in date and no additional trusted certificates',()=>{
 assert.equal(isApprovedProductionCA(ca,Date.parse('2026-12-07T00:00:00Z')),true);
 assert.equal(isApprovedProductionCA(ca,Date.parse('2020-01-01T00:00:00Z')),false);
 assert.equal(isApprovedProductionCA(ca,Date.parse('2032-01-01T00:00:00Z')),false);
 assert.equal(isApprovedProductionCA(ca+ca),false);
 assert.equal(isApprovedProductionCA(ca.replace('MIIDxD','MIIDxE')),false);
 assert.equal(isApprovedProductionCA('-----BEGIN CERTIFICATE-----\\nfixture\\n-----END CERTIFICATE-----'),false);
});

import {X509Certificate} from 'node:crypto';
import {APPROVED_PRODUCTION_IDENTITY} from './production-boundary.mjs';
import {PRODUCTION_CA_FINGERPRINT} from './production-db.mjs';
import {readClosedProofConfig,proveClosedProductionConnection} from './production-connection-proof.mjs';
const approved=APPROVED_PRODUCTION_IDENTITY,now=Date.parse('2026-12-08T00:00:00Z'),commit='a'.repeat(40);
const proofEnv={
 VERCEL:'1',VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',VERCEL_PROJECT_ID:approved.projectId,
 VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',
 VERCEL_GIT_COMMIT_REF:'feat/connect-investor-ux-v1',VERCEL_GIT_COMMIT_SHA:commit,
 BITO_CONNECT_PRODUCTION_ENABLED:'false',BITO_CONNECT_PRODUCTION_PROOF_ENABLED:'true',
 BITO_CONNECT_PRODUCTION_PROOF_COMMIT:commit,BITO_CONNECT_PRODUCTION_PROOF_EXPIRES_MS:String(now+60000),
 BITO_CONNECT_PRODUCTION_CRM_REF:approved.crmProjectRef,BITO_CONNECT_PRODUCTION_EXTERNAL_REF:approved.externalProjectRef,
 BITO_CONNECT_PRODUCTION_ORIGIN:approved.portalOrigin,BITO_CONNECT_PRODUCTION_CRM_POOLER_HOST:approved.crmPoolerHost,
 BITO_CONNECT_PRODUCTION_EXTERNAL_POOLER_HOST:approved.externalPoolerHost,
 BITO_CONNECT_PRODUCTION_CRM_CA:ca,BITO_CONNECT_PRODUCTION_EXTERNAL_CA:ca,
 BITO_CONNECT_PRODUCTION_PORT_PASSWORDS:JSON.stringify(Object.fromEntries(PRODUCTION_DB_PORTS.map(k=>[k,'synthetic-fixture-only-password-1234-'+k])))
};
test('actual CA fingerprint contains all 32 bytes and matches fixture certificate',()=>{
 assert.match(PRODUCTION_CA_FINGERPRINT,/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/);
 assert.equal(new X509Certificate(ca).fingerprint256,PRODUCTION_CA_FINGERPRINT);
 assert.equal(PRODUCTION_CA_FINGERPRINT,'80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA');
});
test('closed proof rejects wrong target, missing approval, expiry, activation or credential mismatch before opening a client',async()=>{
 for(const bad of [{VERCEL_ENV:'preview'},{VERCEL_PROJECT_ID:'wrong'},{VERCEL_GIT_COMMIT_REF:'main'},{VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)},{BITO_CONNECT_PRODUCTION_ENABLED:'true'},{BITO_CONNECT_PRODUCTION_PROOF_ENABLED:'false'},{BITO_CONNECT_PRODUCTION_PROOF_EXPIRES_MS:String(now)},{BITO_CONNECT_PRODUCTION_PROOF_EXPIRES_MS:String(now+900001)},{BITO_CONNECT_PRODUCTION_CRM_REF:'b'.repeat(20)},{BITO_CONNECT_PRODUCTION_PORT_PASSWORDS:'{}'},{BITO_CONNECT_PRODUCTION_EXTERNAL_CA:'wrong'},{BITO_CONNECT_CONNECTION_PROBE_ENABLED:'false'}]){
  let calls=0;assert.deepEqual(await proveClosedProductionConnection({...proofEnv,...bad},'activation',{now,connect(){calls++;throw Error('must not connect');}}),{ok:false});assert.equal(calls,0);
 }
 assert.throws(()=>readClosedProofConfig(proofEnv,'account',now));
});
test('all twelve proof roles use a read-only transaction and close client; only two negative checks allowed',async()=>{
 for(const kind of PRODUCTION_DB_PORTS){
  const events=[],role=kind==='activation'?'bito_portal_production_gate':catalog[kind].role;
  const r=await proveClosedProductionConnection(proofEnv,kind,{now,connect(cfg,k){
   assert.equal(k,kind);assert.equal(cfg.user,role+'.'+(kind==='session'?approved.externalProjectRef:approved.crmProjectRef));assert.equal(cfg.port,6543);
   return {async begin(fn){return fn({async unsafe(sql,values){events.push(sql);if(sql.includes('current_user'))return [{current_role:role,login_role:role,db:'postgres'}];if(sql===ACTIVATION_SQL||sql.includes('bito_connect_auth.session_exists'))return [{allowed:false}];return [];}});},async end(){events.push('close');}};
  }});
  assert.equal(r.ok,true);assert.equal(r.readOnly,true);assert.equal(events[0],'set transaction read only');assert.equal(events.at(-1),'close');assert.equal(events.length,['activation','session'].includes(kind)?5:4);
 }
});
test('proof denies wrong SQL identity and unexpectedly open gate, closes on errors and never retries',async()=>{
 for(const mode of ['role','gate','error']){
  let connections=0,closes=0,queries=0;
  const r=await proveClosedProductionConnection(proofEnv,'activation',{now,connect(){connections++;return {async begin(fn){return fn({async unsafe(s){queries++;if(s.includes('current_user'))return [{current_role:mode==='role'?'postgres':'bito_portal_production_gate',login_role:'bito_portal_production_gate',db:'postgres'}];if(s===ACTIVATION_SQL){if(mode==='error')throw Error('private fake diagnostic');return [{allowed:true}];}return [];}});},async end(){closes++;}};}});
  assert.deepEqual(r,{ok:false});assert.equal(connections,1);assert.equal(closes,1);assert.equal(queries,mode==='role'?3:4);
 }
});
