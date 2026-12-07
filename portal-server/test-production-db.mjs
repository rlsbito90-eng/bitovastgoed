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
