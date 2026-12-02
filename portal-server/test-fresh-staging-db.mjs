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
 const db=createBrochureGenerationDb({host:'db.'+a+'.supabase.co',port:5432,database:'postgres',user:'bito_portal_brochure_generator',password:'fixture-only',ca:'-----BEGIN CERTIFICATE-----'});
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
});
