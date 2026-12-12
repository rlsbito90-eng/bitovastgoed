import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {APPROVED_PRODUCTION_IDENTITY as identity} from './production-boundary.mjs';
import {APPROVED_INTERNAL_TARGET,INTERNAL_DB_PORTS,INTERNAL_RELEASE_BRANCH,assertInternalProductionQuery} from './production-internal-db.mjs';
import {ROLE_SESSION_SQL as s,ROLE_SESSION_ROLES as roles,assertRoleSessionQuery as check} from './production-role-session-queries.mjs';
import {ROLE_SESSION_PRODUCTION_APPROVED,createRoleSessionProductionDbFactories,validateRoleSessionProductionConfigs,runRoleSessionProductionCommand} from './production-role-session-db.mjs';
import {assertBrokerageProductionQuery} from './production-brokerage-queries.mjs';
const id=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const read=[id(1),id(99),id(2)],write=[...read,0,'koper',id(3),'Fictief voorstel'];
test('exact SQL signatures and scope, isolated transports and strict arguments',()=>{
 check('read',s.read,read);check('write',s.append,write);check('write',s.append,[...read,0,'onbekend',null,'Onbekend']);
 for(const [k,q,v] of [['write',s.read,read],['read',s.append,write],['read',s.read+';',read],['read',s.read,read.slice(1)],['read',s.read,[id(1),null,id(2)]],['write',s.append,[...read,0,'beide',id(3),'x']],['write',s.append,[...read,0,'koper',null,'x']],['write',s.append,[...read,0,'onbekend',id(3),'x']],['write',s.append,[...read,-1,'koper',id(3),'x']],['write',s.append,[...read,1.5,'koper',id(3),'x']],['write',s.append,[...read,2147483646,'koper',id(3),'x']],['write',s.append,[...read,0,'koper',id(3),' ']],['write',s.append,[...read,0,'koper',id(3),'a'.repeat(1001)]],['write',s.append,[...write,'extra']]])assert.throws(()=>check(k,q,v));
 assert.throws(()=>assertInternalProductionQuery('history',s.read,read,'durable-v2'));
 assert.throws(()=>assertBrokerageProductionQuery('read',s.read,read));
});
test('runtime connection proof and no replay after uncertain write',async()=>{
 const events=[];let current='postgres',login='postgres',db='postgres';
 const begin=async f=>f({unsafe:async(q)=>{events.push(q);if(q.includes('current_user'))return [{current_role:current,login_role:login,db}];if(q===s.append)throw Error('uncertain');return []}});
 const run=()=>runRoleSessionProductionCommand({kind:'write',statement:s.append,values:write,begin});
 await assert.rejects(run());current=roles.write;await assert.rejects(run());login=current;db='other';await assert.rejects(run());
 assert.equal(events.filter(x=>x===s.append).length,0);
 db='postgres';await assert.rejects(run());assert.equal(events.filter(x=>x===s.append).length,1);
});
test('exact candidate config, separate passwords, no connection even with valid config',()=>{
 const commit='a'.repeat(40),existing=Object.fromEntries(INTERNAL_DB_PORTS.map((k,i)=>[k,'fixture-'+i+'x'.repeat(40)]));
 const env={VERCEL:'1',VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',VERCEL_PROJECT_ID:APPROVED_INTERNAL_TARGET.projectId,VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:INTERNAL_RELEASE_BRANCH,VERCEL_GIT_COMMIT_SHA:commit,BITO_CONNECT_INTERNAL_EXPECTED_COMMIT:commit,BITO_CONNECT_INTERNAL_ENABLED:'true',BITO_CONNECT_INTERNAL_CRM_REF:identity.crmProjectRef,BITO_CONNECT_INTERNAL_EXTERNAL_REF:identity.externalProjectRef,BITO_CONNECT_INTERNAL_CRM_POOLER_HOST:identity.crmPoolerHost,BITO_CONNECT_INTERNAL_ORIGIN:identity.crmOrigin,BITO_CONNECT_INTERNAL_TRANSPORT_SLOT:'durable-v2',BITO_CONNECT_INTERNAL_BROKERAGE_ENABLED:'true',BITO_CONNECT_INTERNAL_BROKERAGE_MODE:'draft-write',BITO_CONNECT_INTERNAL_BROKERAGE_EXPECTED_COMMIT:commit,BITO_CONNECT_INTERNAL_CRM_CA:readFileSync(new URL('./fixtures/supabase-root-2021-ca.pem',import.meta.url),'utf8'),BITO_CONNECT_INTERNAL_PORT_PASSWORDS_V2:JSON.stringify(existing),BITO_CONNECT_INTERNAL_BROKERAGE_PASSWORDS:JSON.stringify({read:'br'.repeat(32)}),BITO_CONNECT_INTERNAL_BROKERAGE_WRITER_PASSWORD:'bw'.repeat(32),BITO_CONNECT_INTERNAL_ROLE_SESSION_ENABLED:'true',BITO_CONNECT_INTERNAL_ROLE_SESSION_EXPECTED_COMMIT:commit,BITO_CONNECT_INTERNAL_ROLE_SESSION_MODE:'draft-write',BITO_CONNECT_INTERNAL_ROLE_SESSION_READ_PASSWORD:'rr'.repeat(32),BITO_CONNECT_INTERNAL_ROLE_SESSION_WRITE_PASSWORD:'rw'.repeat(32)};
 const c=validateRoleSessionProductionConfigs(env);assert.equal(c.read.user,roles.read+'.'+identity.crmProjectRef);assert.equal(c.write.user,roles.write+'.'+identity.crmProjectRef);assert.equal(c.read.host,identity.crmPoolerHost);assert.equal(c.read.port,6543);
 for(const patch of [{VERCEL_ENV:'preview'},{VERCEL_GIT_COMMIT_REF:'review/unapproved'},{BITO_CONNECT_INTERNAL_ROLE_SESSION_EXPECTED_COMMIT:'b'.repeat(40)},{BITO_CONNECT_INTERNAL_CRM_CA:'wrong'},{BITO_CONNECT_INTERNAL_ROLE_SESSION_READ_PASSWORD:existing.account},{BITO_CONNECT_INTERNAL_ROLE_SESSION_READ_PASSWORD:'br'.repeat(32)},{BITO_CONNECT_INTERNAL_ROLE_SESSION_WRITE_PASSWORD:'rr'.repeat(32)},{BITO_CONNECT_INTERNAL_ROLE_SESSION_WRITE_PASSWORD:undefined},{BITO_CONNECT_INTERNAL_ROLE_SESSION_UNREVIEWED:'true'}])assert.throws(()=>validateRoleSessionProductionConfigs({...env,...patch}));
 const ro={...env,BITO_CONNECT_INTERNAL_ROLE_SESSION_MODE:'read-only',BITO_CONNECT_INTERNAL_ROLE_SESSION_WRITE_PASSWORD:undefined};assert.deepEqual(Object.keys(validateRoleSessionProductionConfigs(ro)),['read']);
 assert.throws(()=>validateRoleSessionProductionConfigs({...ro,BITO_CONNECT_INTERNAL_ROLE_SESSION_WRITE_PASSWORD:'rw'.repeat(32)}));
 assert.equal(ROLE_SESSION_PRODUCTION_APPROVED,false);assert.equal(createRoleSessionProductionDbFactories({}),null);assert.throws(()=>createRoleSessionProductionDbFactories(env));assert.throws(()=>createRoleSessionProductionDbFactories(ro));
});
