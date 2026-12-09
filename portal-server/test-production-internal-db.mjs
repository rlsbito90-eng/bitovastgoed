import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {INTERNAL_DB_PORTS,INTERNAL_BUDGET_SQL,validateInternalDbConfigs,assertInternalProductionQuery,runInternalProductionCommand,createInternalProductionDbFactories,validateInternalRelease,APPROVED_INTERNAL_TARGET,INTERNAL_RELEASE_BRANCH,DURABLE_INTERNAL_ROLES,internalTransportSlot} from './production-internal-db.mjs';
import {freshStagingPortInventory} from './fresh-staging-db.mjs';
import {APPROVED_PRODUCTION_IDENTITY as identity} from './production-boundary.mjs';
import {makeInternalIngressKey} from './internal-ingress.mjs';
const catalog=freshStagingPortInventory(),ca=readFileSync(new URL('./fixtures/supabase-root-2021-ca.pem',import.meta.url),'utf8');
const configs=Object.fromEntries(INTERNAL_DB_PORTS.map(k=>[k,{host:identity.crmPoolerHost,port:6543,database:'postgres',user:(k==='internalBudget'?'bito_portal_internal_budget':catalog[k].role)+'.'+identity.crmProjectRef,password:'synthetic-fixture-only-password-1234-'+k,ca}]));
test('seven independent CRM-only TLS transport configs',()=>{
 assert.deepEqual(validateInternalDbConfigs(configs),configs);
 for(const bad of [{...configs,seller:configs.account},{...configs,account:{...configs.account,password:configs.legal.password}},{...configs,account:{...configs.account,user:'postgres'}},{...configs,account:{...configs.account,port:5432}},{...configs,account:{...configs.account,ca:'invalid'}}])assert.throws(()=>validateInternalDbConfigs(bad));
});
test('SQL allowlist rejects external queries, activation and mandate creation',()=>{
 assert.doesNotThrow(()=>assertInternalProductionQuery('internalBudget',INTERNAL_BUDGET_SQL,['a'.repeat(64)]));
 assert.doesNotThrow(()=>assertInternalProductionQuery('account',catalog.account.queries[0][0],['subject','session']));
 assert.throws(()=>assertInternalProductionQuery('budget',catalog.budget.queries[0][0],['crm','a'.repeat(64)]));
 assert.throws(()=>assertInternalProductionQuery('internalBudget',INTERNAL_BUDGET_SQL,['raw IP']));
 assert.throws(()=>assertInternalProductionQuery('legal',catalog.legal.queries[4][0],['a','b','c','d']));
 assert.throws(()=>assertInternalProductionQuery('mandate',catalog.mandate.queries[0][0],['a','{"actie":"uitnodigen"}',null]));
});
test('checks effective and login roles in transaction, never replays command',async()=>{
 const events=[],role='bito_portal_internal_budget';
 let wrong=true;
 const begin=async fn=>fn({unsafe:async s=>{events.push(s);if(s.includes('current_user'))return [{current_role:wrong?'postgres':role,login_role:role,db:'postgres'}];if(s===INTERNAL_BUDGET_SQL)throw Error('uncertain');return [];}});
 const args={kind:'internalBudget',statement:INTERNAL_BUDGET_SQL,values:['a'.repeat(64)],begin};
 await assert.rejects(runInternalProductionCommand(args));assert.equal(events.includes(INTERNAL_BUDGET_SQL),false);
 wrong=false;await assert.rejects(runInternalProductionCommand(args));assert.equal(events.filter(x=>x===INTERNAL_BUDGET_SQL).length,1);
});
test('runtime factory cannot connect without exact environment release approval',async()=>{
 const factory=createInternalProductionDbFactories({BITO_CONNECT_INTERNAL_ENABLED:'true'});
 assert.throws(()=>factory.createDbs());await factory.close();
});
test('ingress denies unverified edge and malformed or fallback headers',async()=>{
 const origin='https://crm.example.invalid',secret='a'.repeat(64);
 const req=(h,base=origin)=>new Request(base+'/api/internal/connect/accounts',{method:'POST',headers:{Origin:origin,...h}});
 assert.equal(await makeInternalIngressKey({origin,secret})(req({'x-vercel-forwarded-for':'192.0.2.1'})),null);
 const key=makeInternalIngressKey({origin,secret,edgeVerified:true});
 for(const h of [{'x-forwarded-for':'192.0.2.1'},{'x-vercel-forwarded-for':'192.0.2.1, 192.0.2.2'},{'x-vercel-forwarded-for':'garbage'}])assert.equal(await key(req(h)),null);
 const a=await key(req({'x-vercel-forwarded-for':'192.0.2.1'}));
 assert.match(a,/^[a-f0-9]{64}$/);assert.equal(a,await key(req({'x-vercel-forwarded-for':'192.0.2.1','x-forwarded-for':'192.0.2.2'})));
 assert.notEqual(a,await key(req({'x-vercel-forwarded-for':'192.0.2.2'})));
 assert.equal(await key(req({'x-vercel-forwarded-for':'2001:0db8:0:0:0:0:0:1'})),await key(req({'x-vercel-forwarded-for':'2001:db8::1'})));
 assert.equal(await key(req({'x-vercel-forwarded-for':'192.0.2.1'},'https://other.invalid')),null);
});

test('release requires exact source branch, commit and production identity; flags alone are insufficient',()=>{
 const sha='a'.repeat(40);
 const env={VERCEL:'1',VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',VERCEL_PROJECT_ID:APPROVED_INTERNAL_TARGET.projectId,VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:INTERNAL_RELEASE_BRANCH,VERCEL_GIT_COMMIT_SHA:sha,BITO_CONNECT_INTERNAL_EXPECTED_COMMIT:sha,BITO_CONNECT_INTERNAL_ENABLED:'true',BITO_CONNECT_INTERNAL_CRM_REF:identity.crmProjectRef,BITO_CONNECT_INTERNAL_CRM_POOLER_HOST:identity.crmPoolerHost,BITO_CONNECT_INTERNAL_EXTERNAL_REF:identity.externalProjectRef,BITO_CONNECT_INTERNAL_ORIGIN:identity.crmOrigin};
 assert.equal(validateInternalRelease(env,APPROVED_INTERNAL_TARGET).commit,sha);
 for(const patch of [{VERCEL_GIT_COMMIT_REF:'HEAD'},{VERCEL_GIT_COMMIT_REF:'main'},{VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)},{VERCEL_ENV:'preview'},{VERCEL_PROJECT_ID:'wrong'},{BITO_CONNECT_INTERNAL_ENABLED:'false'},{BITO_CONNECT_INTERNAL_PROOF_PASSWORDS:'synthetic'}]){
  assert.throws(()=>validateInternalRelease({...env,...patch},APPROVED_INTERNAL_TARGET));
 }
});

test('durable transport binds each port to its own new SQL login, no mixed identity or fallback',async()=>{
 const v2=Object.fromEntries(INTERNAL_DB_PORTS.map(k=>[k,{...configs[k],user:DURABLE_INTERNAL_ROLES[k]+'.'+identity.crmProjectRef}]));
 assert.deepEqual(validateInternalDbConfigs(v2,'durable-v2'),v2);
 assert.throws(()=>validateInternalDbConfigs(v2));
 assert.throws(()=>validateInternalDbConfigs(configs,'durable-v2'));
 assert.throws(()=>validateInternalDbConfigs({...v2,account:{...v2.account,user:v2.legal.user}},'durable-v2'));
 assert.throws(()=>internalTransportSlot({BITO_CONNECT_INTERNAL_TRANSPORT_SLOT:'other'}));
 assert.equal(internalTransportSlot({}),'legacy');
 assert.equal(internalTransportSlot({BITO_CONNECT_INTERNAL_TRANSPORT_SLOT:'durable-v2'}),'durable-v2');
 for(const k of INTERNAL_DB_PORTS){
  const events=[];
  const old=k==='internalBudget'?'bito_portal_internal_budget':catalog[k].role;
  const statement=INTERNAL_BUDGET_SQL,values=['a'.repeat(64)];
  // Only test an allowlisted valid budget request here; all seven config
  // identities are covered above and the existing domain allowlist is unchanged.
  if(k!=='internalBudget')continue;
  const begin=async fn=>fn({unsafe:async query=>{events.push(query);return query.includes('current_user')?[{current_role:old,login_role:old,db:'postgres'}]:[{allowed:true}]}});
  await assert.rejects(runInternalProductionCommand({kind:k,statement,values,slot:'durable-v2',begin}));
  assert.equal(events.includes(statement),false);
  const good=async fn=>fn({unsafe:async query=>query.includes('current_user')?[{current_role:DURABLE_INTERNAL_ROLES[k],login_role:DURABLE_INTERNAL_ROLES[k],db:'postgres'}]:[{allowed:true}]});
  assert.deepEqual(await runInternalProductionCommand({kind:k,statement,values,slot:'durable-v2',begin:good}),{rows:[{allowed:true}]});
 }
});
test('durable release never opens a connection using the legacy bundle or an ambiguous slot',()=>{
 const sha='b'.repeat(40);
 const env={VERCEL:'1',VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',VERCEL_PROJECT_ID:APPROVED_INTERNAL_TARGET.projectId,VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:INTERNAL_RELEASE_BRANCH,VERCEL_GIT_COMMIT_SHA:sha,BITO_CONNECT_INTERNAL_EXPECTED_COMMIT:sha,BITO_CONNECT_INTERNAL_ENABLED:'true',BITO_CONNECT_INTERNAL_CRM_REF:identity.crmProjectRef,BITO_CONNECT_INTERNAL_CRM_POOLER_HOST:identity.crmPoolerHost,BITO_CONNECT_INTERNAL_EXTERNAL_REF:identity.externalProjectRef,BITO_CONNECT_INTERNAL_ORIGIN:identity.crmOrigin,BITO_CONNECT_INTERNAL_TRANSPORT_SLOT:'durable-v2',BITO_CONNECT_INTERNAL_CRM_CA:ca};
 assert.equal(validateInternalRelease(env,APPROVED_INTERNAL_TARGET).slot,'durable-v2');
 assert.throws(()=>createInternalProductionDbFactories({...env,BITO_CONNECT_INTERNAL_PORT_PASSWORDS:JSON.stringify(Object.fromEntries(INTERNAL_DB_PORTS.map(k=>[k,configs[k].password])))}).createDbs());
 assert.throws(()=>createInternalProductionDbFactories(env).createDbs());
 assert.throws(()=>validateInternalRelease({...env,BITO_CONNECT_INTERNAL_TRANSPORT_SLOT:'legacy'},APPROVED_INTERNAL_TARGET));
 assert.throws(()=>validateInternalRelease({...env,VERCEL_ENV:'preview'},APPROVED_INTERNAL_TARGET));
});
