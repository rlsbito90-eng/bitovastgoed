import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {INTERNAL_DB_PORTS,INTERNAL_BUDGET_SQL,validateInternalDbConfigs,assertInternalProductionQuery,runInternalProductionCommand,createInternalProductionDbFactories} from './production-internal-db.mjs';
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
test('runtime factory cannot connect without source release approval',async()=>{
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
