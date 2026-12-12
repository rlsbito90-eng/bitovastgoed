import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {APPROVED_PRODUCTION_IDENTITY as identity} from './production-boundary.mjs';
import {APPROVED_INTERNAL_TARGET,INTERNAL_DB_PORTS,INTERNAL_RELEASE_BRANCH} from './production-internal-db.mjs';
import {test} from 'node:test';
import {BROKERAGE_SQL as s,BROKERAGE_ROLES,assertBrokerageProductionQuery as check} from './production-brokerage-queries.mjs';
import {BROKERAGE_PRODUCTION_APPROVED,BROKERAGE_PRODUCTION_WRITE_APPROVED,createBrokerageProductionDbFactories,validateBrokerageProductionConfigs,runBrokerageProductionCommand} from './production-brokerage-db.mjs';
import {assertInternalProductionQuery} from './production-internal-db.mjs';
import {assertProductionQuery} from './production-db.mjs';
import {assertFreshStagingQuery} from './fresh-staging-db.mjs';
const id=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const payload={status:'concept',basis_kind:'bod',basis_cents:250000000,basis_description:'Test bod',rate_bp:150,fixed_cents:null,bito_share_bp:5000,partner_allocations:[{relationId:id(5),shareBp:5000}],bid_id:id(6),deal_id:null,exact_terms:null,evidence_reference:null,change_reason:'Nieuw'};
const write=(p=payload)=>[id(1),id(2),null,id(3),'koper',0,JSON.stringify(p)];
test('four exact SQL facades and role separation; no generic access or wrong scopes',()=>{
 for(const [sql,v] of [[s.list,[id(1),id(2),null]],[s.history,[id(1),id(2),id(3),null]],[s.linked,[id(1),'deal',id(3),id(2),null]],[s.linked,[id(1),'relatie',id(3),null,null]]]){
  check('read',sql,v);
  assert.throws(()=>check('write',sql,v));assert.throws(()=>check('read',sql+';',v));assert.throws(()=>check('read',sql,[...v,null]));
  assert.throws(()=>check('read',sql,['bad',...v.slice(1)]));
  assert.throws(()=>assertInternalProductionQuery('history',sql,v,'durable-v2'));
  assert.throws(()=>assertFreshStagingQuery('history',sql,v));
  assert.throws(()=>assertProductionQuery('receipt',sql,v,'abcdefghijklmnopqrst'));
 }
 assert.throws(()=>check('read',s.linked,[id(1),'relatie',id(3),id(2),null]));
 assert.throws(()=>check('read',s.linked,[id(1),'bod',id(3),null,null]));
 check('write',s.append,write());
 assert.throws(()=>check('read',s.append,write()));
 for(const p of [{...payload,status:'akkoord_gecontroleerd',evidence_reference:'test'},{...payload,status:'ingetrokken'},{...payload,evidence_reference:'test'},{...payload,actor:id(7)},{...payload,bito_share_bp:4999},{...payload,partner_allocations:[{relationId:id(3),shareBp:5000}]},{...payload,rate_bp:1.5},{...payload,bid_id:null},{...payload,status:'voorgesteld',exact_terms:null}])assert.throws(()=>check('write',s.append,write(p)));
 check('write',s.append,[id(1),id(2),id(4),id(3),'koper',1,JSON.stringify({...payload,status:'voorgesteld',exact_terms:'Exact voorstel'})]);
});
test('source approval alone cannot enable either transport; exact deployment configuration required',()=>{
 assert.equal(BROKERAGE_PRODUCTION_APPROVED,true);assert.equal(BROKERAGE_PRODUCTION_WRITE_APPROVED,true);assert.equal(createBrokerageProductionDbFactories({}),null);
 for(const env of [{BITO_CONNECT_INTERNAL_BROKERAGE_ENABLED:'true'},{BITO_CONNECT_INTERNAL_BROKERAGE_PASSWORDS:'{}'},{BITO_CONNECT_INTERNAL_BROKERAGE_EXPECTED_COMMIT:'a'.repeat(40)},{BITO_CONNECT_INTERNAL_BROKERAGE_WRITER_PASSWORD:'w'.repeat(64)}])assert.throws(()=>createBrokerageProductionDbFactories(env));
});
test('transaction proves current AND login role and database, never retries dispatched write',async()=>{
 const events=[];let role='postgres',login='postgres',database='postgres';
 const begin=async f=>f({unsafe:async(sql,v)=>{events.push(sql);if(sql.includes('current_user'))return [{current_role:role,login_role:login,db:database}];if(sql===s.append)throw Error('unknown outcome');return []}});
 const run=()=>runBrokerageProductionCommand({kind:'write',statement:s.append,values:write(),begin});
 await assert.rejects(run());assert.equal(events.includes(s.append),false);
 role=BROKERAGE_ROLES.write;await assert.rejects(run());assert.equal(events.includes(s.append),false);
 login=role;database='other';await assert.rejects(run());assert.equal(events.includes(s.append),false);
 database='postgres';await assert.rejects(run());assert.equal(events.filter(x=>x===s.append).length,1);
});

test('exact canonical target, pinned CA, durable slot and nine distinct passwords',()=>{
 const commit='a'.repeat(40);
 const existing=Object.fromEntries(INTERNAL_DB_PORTS.map((k,i)=>[k,'existing-synthetic-'+i+'x'.repeat(32)]));
 const p={read:'read-synthetic-'+'r'.repeat(32),write:'write-synthetic-'+'w'.repeat(32)};
 const env={VERCEL:'1',VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',VERCEL_PROJECT_ID:APPROVED_INTERNAL_TARGET.projectId,VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:INTERNAL_RELEASE_BRANCH,VERCEL_GIT_COMMIT_SHA:commit,BITO_CONNECT_INTERNAL_EXPECTED_COMMIT:commit,BITO_CONNECT_INTERNAL_ENABLED:'true',BITO_CONNECT_INTERNAL_CRM_REF:identity.crmProjectRef,BITO_CONNECT_INTERNAL_EXTERNAL_REF:identity.externalProjectRef,BITO_CONNECT_INTERNAL_CRM_POOLER_HOST:identity.crmPoolerHost,BITO_CONNECT_INTERNAL_ORIGIN:identity.crmOrigin,BITO_CONNECT_INTERNAL_TRANSPORT_SLOT:'durable-v2',BITO_CONNECT_INTERNAL_BROKERAGE_ENABLED:'true',BITO_CONNECT_INTERNAL_BROKERAGE_MODE:'draft-write',BITO_CONNECT_INTERNAL_BROKERAGE_EXPECTED_COMMIT:commit,BITO_CONNECT_INTERNAL_CRM_CA:readFileSync(new URL('./fixtures/supabase-root-2021-ca.pem',import.meta.url),'utf8'),BITO_CONNECT_INTERNAL_PORT_PASSWORDS_V2:JSON.stringify(existing),BITO_CONNECT_INTERNAL_BROKERAGE_PASSWORDS:JSON.stringify({read:p.read}),BITO_CONNECT_INTERNAL_BROKERAGE_WRITER_PASSWORD:p.write};
 const c=validateBrokerageProductionConfigs(env);assert.equal(c.read.user,BROKERAGE_ROLES.read+'.'+identity.crmProjectRef);assert.equal(c.write.user,BROKERAGE_ROLES.write+'.'+identity.crmProjectRef);assert.equal(c.read.port,6543);assert.equal(c.read.host,identity.crmPoolerHost);
 for(const change of [{VERCEL_ENV:'preview'},{VERCEL_PROJECT_ID:'wrong'},{BITO_CONNECT_INTERNAL_TRANSPORT_SLOT:undefined},{BITO_CONNECT_INTERNAL_BROKERAGE_EXPECTED_COMMIT:'b'.repeat(40)},{BITO_CONNECT_INTERNAL_CRM_CA:'wrong'},{BITO_CONNECT_INTERNAL_BROKERAGE_WRITER_PASSWORD:p.read},{BITO_CONNECT_INTERNAL_BROKERAGE_WRITER_PASSWORD:existing.account},{BITO_CONNECT_INTERNAL_BROKERAGE_WRITER_PASSWORD:undefined},{BITO_CONNECT_INTERNAL_BROKERAGE_WRITER_PASSWORD:'short'},{BITO_CONNECT_INTERNAL_BROKERAGE_PASSWORDS:JSON.stringify(p)},{BITO_CONNECT_INTERNAL_BROKERAGE_PASSWORDS:JSON.stringify({read:existing.account})},{BITO_CONNECT_INTERNAL_PORT_PASSWORDS:'{}'},{BITO_CONNECT_PRODUCTION_PORT_PASSWORDS:'{}'},{BITO_CONNECT_INTERNAL_BROKERAGE_PASSWORDS:JSON.stringify({...p,extra:'x'.repeat(32)})}])assert.throws(()=>validateBrokerageProductionConfigs({...env,...change}));
 const reader={...env,BITO_CONNECT_INTERNAL_BROKERAGE_MODE:'read-only',BITO_CONNECT_INTERNAL_BROKERAGE_WRITER_PASSWORD:undefined};
 const only=validateBrokerageProductionConfigs(reader);
 assert.deepEqual(Object.keys(only),['read']);
 assert.equal(only.read.user,BROKERAGE_ROLES.read+'.'+identity.crmProjectRef);
 for(const change of [{BITO_CONNECT_INTERNAL_BROKERAGE_MODE:undefined},{BITO_CONNECT_INTERNAL_BROKERAGE_MODE:'auto'},{BITO_CONNECT_INTERNAL_BROKERAGE_MODE:'draft-write'},{BITO_CONNECT_INTERNAL_BROKERAGE_WRITER_PASSWORD:p.write},{BITO_CONNECT_INTERNAL_BROKERAGE_PASSWORDS:JSON.stringify(p)},{BITO_CONNECT_INTERNAL_BROKERAGE_PASSWORDS:JSON.stringify({read:existing.account})}])assert.throws(()=>validateBrokerageProductionConfigs({...reader,...change}));
 const readerFactory=createBrokerageProductionDbFactories(reader);
 assert.ok(readerFactory);assert.equal(typeof readerFactory.createDbs,'function');
 // Factory construction validates configuration without connecting to a database.
 assert.throws(()=>createBrokerageProductionDbFactories({...reader,VERCEL_ENV:'preview'}));
 assert.throws(()=>createBrokerageProductionDbFactories({...reader,VERCEL_GIT_COMMIT_REF:'review/unapproved'}));
 const writerFactory=createBrokerageProductionDbFactories(env);assert.ok(writerFactory);assert.equal(typeof writerFactory.createDbs,'function');
 assert.throws(()=>createBrokerageProductionDbFactories({...env,BITO_CONNECT_INTERNAL_BROKERAGE_WRITER_PASSWORD:undefined}));
 assert.throws(()=>createBrokerageProductionDbFactories({...env,VERCEL_ENV:'preview'}));
});
