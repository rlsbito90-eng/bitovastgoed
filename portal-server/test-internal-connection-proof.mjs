import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {readInternalProofConfig,proveInternalConnection} from './internal-connection-proof.mjs';
import {INTERNAL_DB_PORTS} from './production-internal-db.mjs';
import {freshStagingPortInventory} from './fresh-staging-db.mjs';
import {APPROVED_PRODUCTION_IDENTITY as id} from './production-boundary.mjs';
const catalog=freshStagingPortInventory(),now=Date.parse('2026-12-08T00:00:00Z'),commit='a'.repeat(40);
const ca=readFileSync(new URL('./fixtures/supabase-root-2021-ca.pem',import.meta.url),'utf8');
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_PROJECT_ID:'prj_QMx7ArR38iYAz1WApdqKYqWBOzkn',VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:'integration/connect-crm-20261208',VERCEL_GIT_COMMIT_SHA:commit,BITO_CONNECT_INTERNAL_PROOF_COMMIT:commit,BITO_CONNECT_INTERNAL_ENABLED:'false',BITO_CONNECT_PRODUCTION_ENABLED:'false',BITO_CONNECT_INTERNAL_PROOF_ENABLED:'true',BITO_CONNECT_INTERNAL_CRM_REF:id.crmProjectRef,BITO_CONNECT_INTERNAL_CRM_POOLER_HOST:id.crmPoolerHost,BITO_CONNECT_INTERNAL_EXTERNAL_REF:id.externalProjectRef,BITO_CONNECT_INTERNAL_ORIGIN:id.crmOrigin,BITO_CONNECT_INTERNAL_CRM_CA:ca,BITO_CONNECT_INTERNAL_PROOF_EXPIRES_MS:String(now+60000),BITO_CONNECT_INTERNAL_PROOF_PASSWORDS:JSON.stringify(Object.fromEntries(INTERNAL_DB_PORTS.map(k=>[k,'synthetic-only-password-123456789-'+k])))};
test('seven independent read-only internal connections with exact roles and cleanup',async()=>{
 for(const kind of INTERNAL_DB_PORTS){
  const events=[],role=kind==='internalBudget'?'bito_portal_internal_budget':catalog[kind].role;
  const r=await proveInternalConnection(env,kind,{now,connect(c,k){
   assert.equal(k,kind);assert.equal(c.user,role+'.'+id.crmProjectRef);assert.equal(c.host,id.crmPoolerHost);
   return {async begin(fn){return fn({async unsafe(s){events.push(s);if(s.includes('current_user'))return [{current_role:role,login_role:role,db:'postgres'}];if(s.includes('runtime_internal_session_exists'))return [{allowed:false}];return [];}})},async end(){events.push('close');}};
  }});
  assert.equal(r.ok,true);assert.equal(events[0],'set transaction read only');assert.equal(events.at(-1),'close');assert.equal(events.length,kind==='account'?5:4);
 }
});
test('wrong target, missing or expired authorization, shared passwords and runtime credentials fail before connection',async()=>{
 for(const patch of [{VERCEL_ENV:'production'},{VERCEL_TARGET_ENV:'production'},{VERCEL_PROJECT_ID:'prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh'},{BITO_CONNECT_PRODUCTION_ENABLED:'true'},{VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)},{BITO_CONNECT_INTERNAL_ENABLED:'true'},{BITO_CONNECT_INTERNAL_PROOF_EXPIRES_MS:String(now)},{BITO_CONNECT_INTERNAL_PROOF_PASSWORDS:'{}'},{BITO_CONNECT_INTERNAL_PORT_PASSWORDS:'forbidden'},{BITO_CONNECT_INTERNAL_DIRECTORY_SECRET:'forbidden'},{BITO_CONNECT_PRODUCTION_PORT_PASSWORDS:'forbidden'}]){
  let count=0;assert.deepEqual(await proveInternalConnection({...env,...patch},'account',{now,connect(){count++;throw Error('must not connect');}}),{ok:false});assert.equal(count,0);
 }
 assert.throws(()=>readInternalProofConfig(env,'seller',now));
});
test('wrong database identity, active synthetic session and SQL error fail closed and close once',async()=>{
 for(const mode of ['role','session','error']){
  let closes=0,connections=0;
  const r=await proveInternalConnection(env,'account',{now,connect(){connections++;return {async begin(fn){return fn({async unsafe(s){if(s.includes('current_user'))return [{current_role:mode==='role'?'postgres':catalog.account.role,login_role:catalog.account.role,db:'postgres'}];if(s.includes('runtime_internal_session_exists')){if(mode==='error')throw Error('private fixture diagnostic');return [{allowed:true}];}return [];}})},async end(){closes++;}};}});
  assert.deepEqual(r,{ok:false});assert.equal(connections,1);assert.equal(closes,1);
 }
});
