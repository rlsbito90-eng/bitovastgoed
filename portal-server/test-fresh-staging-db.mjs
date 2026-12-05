import assert from 'node:assert/strict';
import test from 'node:test';
import {validateFreshStagingDb,assertFreshStagingQuery,createFreshStagingDb} from './fresh-staging-db.mjs';
import {createBrochureGenerationDb} from './brochure-generation-db.mjs';
const a='a'.repeat(20),b='b'.repeat(20),reserved='c'.repeat(20);
const cfg={environment:'staging',enabled:true,projectRef:a,externalProjectRef:b,approvedStagingProjectRefs:[a,b],reservedProjectRefs:[reserved],host:'db.'+a+'.supabase.co',port:5432,database:'postgres',user:'bito_portal_terms_worker',password:'synthetic-fixture-only-password',ca:'-----BEGIN CERTIFICATE-----'};
test('fresh transport is default-off, role-specific and staging-only',()=>{
 assert.equal(validateFreshStagingDb('terms',cfg),cfg.user);
 for(const overrides of [{enabled:false},{environment:'production'},{host:'localhost'},{projectRef:reserved,host:'db.'+reserved+'.supabase.co'},{externalProjectRef:a},{approvedStagingProjectRefs:[a,reserved]},{reservedProjectRefs:[]},{user:'postgres'},{ca:''},{port:6543}])
  assert.throws(()=>validateFreshStagingDb('terms',{...cfg,...overrides}),/Invalid isolated/);
 assert.throws(()=>validateFreshStagingDb('offer',cfg));
 assert.throws(()=>validateFreshStagingDb('unknown',cfg));
});
test('exact SQL contracts and bounded arguments are separated by role',()=>{
 const sql='select bito_portal_private.runtime_v1_terms($1::text,$2::text,$3::text,$4::text,$5::text::jsonb) as result';
 const args=['https://'+b+'.supabase.co/auth/v1','fixture','fake@example.invalid','object','{}'];
 assert.doesNotThrow(()=>assertFreshStagingQuery('terms',sql,args));
 assert.throws(()=>assertFreshStagingQuery('offer',sql,args));
 assert.throws(()=>assertFreshStagingQuery('terms',sql+';',args));
 assert.throws(()=>assertFreshStagingQuery('terms',sql,args.slice(1)));
 assert.throws(()=>assertFreshStagingQuery('terms',sql,[...args.slice(0,4),'x'.repeat(65537)]));
 const db=createFreshStagingDb('terms',cfg);
 // Validation occurs before connection reservation; no network request.
 return assert.rejects(db.query('select 1',[]),/Unsupported staging operation/).finally(()=>db.close());
});
test('non-fixture PDF storage rejects missing or malformed lease before connecting',async()=>{
 const db=createBrochureGenerationDb({...cfg,user:'bito_portal_brochure_generator'});
 assert.throws(()=>createBrochureGenerationDb({...cfg,user:'bito_portal_brochure_generator',environment:'production'}));
 assert.throws(()=>createBrochureGenerationDb({...cfg,user:'bito_portal_brochure_generator',host:'db.'+reserved+'.supabase.co'}));
 try{
  const args=['00000000-0000-4000-8000-000000000001',1,'a'.repeat(64),Buffer.from('%PDF-fixture')];
  assert.equal(await db.save(...args),false);
  assert.equal(await db.save(...args,'invalid'),false);
 }finally{await db.close();}
});

test('external session port connects only to external auth target',()=>{
 const session={...cfg,user:'bito_portal_external_session',host:'db.'+b+'.supabase.co'};
 assert.equal(validateFreshStagingDb('session',session),session.user);
 assert.throws(()=>validateFreshStagingDb('session',{...session,host:cfg.host}));
 assert.throws(()=>validateFreshStagingDb('terms',{...cfg,host:session.host}));
 const query='select bito_connect_auth.session_exists($1::uuid,$2::uuid) as allowed';
 assert.doesNotThrow(()=>assertFreshStagingQuery('session',query,['id','session']));
 assert.throws(()=>assertFreshStagingQuery('account',query,['id','session']));
 const crmQuery='select bito_portal_private.runtime_internal_session_exists($1::uuid,$2::uuid) as allowed';
 assert.doesNotThrow(()=>assertFreshStagingQuery('account',crmQuery,['id','session']));
 assert.throws(()=>assertFreshStagingQuery('session',crmQuery,['id','session']));
 assert.throws(()=>validateFreshStagingDb('account',{...cfg,user:'bito_portal_account_admin',host:session.host}));
});

import {freshStagingPortInventory,FRESH_HTTP_DB_KINDS,validateFreshHttpDbConfigs,createFreshHttpDbs} from './fresh-staging-db.mjs';
test('complete HTTP transport validates every isolated credential before client construction',async()=>{
 const catalog=freshStagingPortInventory();
 assert.equal(FRESH_HTTP_DB_KINDS.length,17);
 const configs=Object.fromEntries(FRESH_HTTP_DB_KINDS.map(k=>[k,{...cfg,user:catalog[k].role,password:'synthetic-unique-password-'+k,host:'db.'+(k==='session'?b:a)+'.supabase.co'}]));
 assert.doesNotThrow(()=>validateFreshHttpDbConfigs(configs));
 const {session,...missing}=configs;
 assert.throws(()=>validateFreshHttpDbConfigs(missing));
 assert.throws(()=>validateFreshHttpDbConfigs({...configs,session:{...session,host:cfg.host}}));
 assert.throws(()=>validateFreshHttpDbConfigs({...configs,offer:{...configs.offer,password:configs.action.password}}));
 assert.throws(()=>validateFreshHttpDbConfigs({...configs,live:{...configs.live,reservedProjectRefs:['d'.repeat(20)]}}));
 assert.throws(()=>validateFreshHttpDbConfigs({...configs,budget:{...configs.budget,enabled:false}}));
 const batch=createFreshHttpDbs(configs);
 try{assert.deepEqual(Object.keys(batch.dbs),FRESH_HTTP_DB_KINDS);await assert.rejects(batch.dbs.offer.query('select 1',[]),/Unsupported staging operation/);}
 finally{await batch.close();}
 assert.throws(()=>{catalog.offer.queries[0][0]='select 1';},TypeError);
});

import {FRESH_ALL_DB_KINDS,validateFreshAllDbConfigs} from './fresh-staging-db.mjs';
test('release preflight includes all HTTP and worker connections and forbids shared passwords',()=>{
 const catalog=freshStagingPortInventory();
 assert.equal(FRESH_ALL_DB_KINDS.length,22);
 assert.deepEqual([...FRESH_ALL_DB_KINDS].sort(),Object.keys(catalog).sort());
 const configs=Object.fromEntries(FRESH_ALL_DB_KINDS.map(k=>[k,{...cfg,user:catalog[k].role,password:'synthetic-unique-password-'+k,host:'db.'+(k==='session'?b:a)+'.supabase.co'}]));
 assert.doesNotThrow(()=>validateFreshAllDbConfigs(configs));
 assert.throws(()=>validateFreshAllDbConfigs({...configs,brochure:{...configs.brochure,password:configs.offer.password}}));
 const {brochure,...missing}=configs;
 assert.throws(()=>validateFreshAllDbConfigs(missing));
 const store=catalog.brochure.queries.find(([sql])=>sql.includes('runtime_store_brochure'))[0];
 assert.doesNotThrow(()=>assertFreshStagingQuery('brochure',store,['id',1,'lease','hash',Buffer.from('%PDF-fixture')]));
 assert.throws(()=>assertFreshStagingQuery('offer',store,['id',1,'lease','hash',Buffer.from('%PDF-fixture')]));
 assert.throws(()=>assertFreshStagingQuery('brochure',store,['id',1,'lease','hash','not bytes']));
});

test('transient pooler authentication is retried once before any command, never other failures',async()=>{
 const {reserveFreshVerified}=await import('./fresh-staging-db.mjs');
 let attempts=0,releases=0,waits=0,commands=0;
 const conn={release(){releases++;}};
 const reserve=async()=>{attempts++;return conn;};
 const verify=async()=>{if(attempts===1)throw Object.assign(Error('fixture'),{code:'28P01'});};
 const verified=await reserveFreshVerified(reserve,verify,async ms=>{assert.equal(ms,2000);waits++;});
 assert.equal(verified,conn);commands++;verified.release();
 assert.deepEqual({attempts,releases,waits,commands},{attempts:2,releases:2,waits:1,commands:1});
 attempts=0;
 await assert.rejects(reserveFreshVerified(reserve,async()=>{throw Object.assign(Error('denied'),{code:'42501'});},async()=>assert.fail('unexpected retry')),{code:'42501'});
 assert.equal(attempts,1);
 attempts=0;
 await assert.rejects(reserveFreshVerified(reserve,async()=>{throw Object.assign(Error('denied'),{code:'28P01'});},async()=>{}),{code:'28P01'});
 assert.equal(attempts,2);
});


test('transaction mode keeps verification and one command in a single transaction, with no replay',async()=>{
 const {freshVerifiedTransaction}=await import('./fresh-staging-db.mjs');
 const events=[],conn={unsafe:async statement=>{events.push(statement);}};
 const begin=async f=>{events.push('begin');try{const result=await f(conn);events.push('commit');return result;}catch(e){events.push('rollback');throw e;}};
 const verify=async c=>{assert.equal(c,conn);events.push('verify');};
 assert.equal(await freshVerifiedTransaction(begin,verify,async c=>{assert.equal(c,conn);events.push('execute');return 42;}),42);
 assert.deepEqual(events,['begin',"set local statement_timeout = '5s'",'verify','execute','commit']);
 events.length=0;
 await assert.rejects(freshVerifiedTransaction(begin,async()=>{events.push('verify');throw Error('wrong identity');},async()=>assert.fail('unverified command')),/wrong identity/);
 assert.deepEqual(events,['begin',"set local statement_timeout = '5s'",'verify','rollback']);
 events.length=0;
 await assert.rejects(freshVerifiedTransaction(begin,verify,async()=>{events.push('execute');throw Object.assign(Error('unknown result'),{code:'ECHECKOUTFAILED'});}),/unknown result/);
 assert.deepEqual(events,['begin',"set local statement_timeout = '5s'",'verify','execute','rollback']);
});
