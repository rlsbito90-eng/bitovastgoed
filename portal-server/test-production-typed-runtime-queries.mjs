import test from 'node:test';
import assert from 'node:assert/strict';
import {TYPED_RUNTIME_PRODUCTION_APPROVED,TYPED_RUNTIME_SQL,assertTypedRuntimeQuery,typedRuntimeMode,typedRuntimeReleaseEnabled} from './production-typed-runtime-queries.mjs';
import {assertInternalProductionQuery} from './production-internal-db.mjs';
const a='20000000-0000-4000-8000-000000000001',s='20000000-0000-4000-8000-000000000002',o='20000000-0000-4000-8000-000000000003',p='20000000-0000-4000-8000-000000000004';
const config=[a,s,JSON.stringify({actie:'lezen',objectId:o,publicationId:p})];
const publication=[a,s,o,JSON.stringify({actie:'publiceren',objectId:o,id:p,expectedRevision:5,expectedConfigRevision:1})];
test('closed production gate cannot be bypassed by valid new query',()=>{
 assert.equal(TYPED_RUNTIME_PRODUCTION_APPROVED,true); // source candidate, not deployment approval
 const release={slot:'durable-v2',commit:'a'.repeat(40)};
 assert.equal(typedRuntimeReleaseEnabled({},release),false);
 assert.equal(typedRuntimeReleaseEnabled({BITO_CONNECT_INTERNAL_TYPED_RUNTIME_ENABLED:'true',BITO_CONNECT_INTERNAL_TYPED_RUNTIME_EXPECTED_COMMIT:'b'.repeat(40)},release),false);
 assert.equal(typedRuntimeReleaseEnabled({BITO_CONNECT_INTERNAL_TYPED_RUNTIME_ENABLED:'true',BITO_CONNECT_INTERNAL_TYPED_RUNTIME_EXPECTED_COMMIT:release.commit},release),true);
 for(const [kind,sql,values] of [['legal',TYPED_RUNTIME_SQL.config,config],['publication',TYPED_RUNTIME_SQL.publication,publication]]){
  assert.doesNotThrow(()=>assertTypedRuntimeQuery(kind,sql,values,'durable-v2'));
  assert.throws(()=>assertInternalProductionQuery(kind,sql,values,'durable-v2'));
  assert.doesNotThrow(()=>assertInternalProductionQuery(kind,sql,values,'durable-v2',true));
  assert.throws(()=>assertTypedRuntimeQuery(kind,sql,values,'legacy'));
  assert.throws(()=>assertTypedRuntimeQuery(kind,sql,[values[0],null,...values.slice(2)],'durable-v2'));
  assert.throws(()=>assertTypedRuntimeQuery(kind,sql+';',values,'durable-v2'));
 }
});
test('fixed ports reject legacy shape and wrong object, review and revision',()=>{
 assert.throws(()=>assertTypedRuntimeQuery('publication',TYPED_RUNTIME_SQL.config,config,'durable-v2'));
 assert.throws(()=>assertTypedRuntimeQuery('publication',TYPED_RUNTIME_SQL.publication,[a,s,p,publication[3]],'durable-v2'));
 const command=JSON.parse(publication[3]);delete command.expectedConfigRevision;
 assert.throws(()=>assertTypedRuntimeQuery('publication',TYPED_RUNTIME_SQL.publication,[a,s,o,JSON.stringify(command)],'durable-v2'));
 assert.throws(()=>assertTypedRuntimeQuery('legal',TYPED_RUNTIME_SQL.config,[a,s,JSON.stringify({actie:'opslaan',objectId:o,publicationId:p,expectedPublicationRevision:1,expectedConfigRevision:0,selection:{clauses:[]}})],'durable-v2'));
});

test('cutover accepts only complete capability states, not partial or incorrect ACLs',()=>{
 const old={installed:false,executable:false,legacy_execute:true,implementation_installed:false,implementation_execute:false};
 const l={...old,installed:true,executable:true,legacy_execute:false};
 const p={...old,installed:true,executable:true,implementation_installed:true};
 assert.equal(typedRuntimeMode(old,old),'voorbereiding');
 assert.equal(typedRuntimeMode(l,p),'typed_v1');
 for(const [a,b] of [[l,old],[old,p],[{...l,legacy_execute:true},p],[l,{...p,implementation_execute:true}],[l,{...p,executable:false}],[{},p],[l,null]])assert.equal(typedRuntimeMode(a,b),'geblokkeerd');
 for(const [kind,sql] of [['legal',TYPED_RUNTIME_SQL.legalStatus],['publication',TYPED_RUNTIME_SQL.publicationStatus]]){
  assert.doesNotThrow(()=>assertTypedRuntimeQuery(kind,sql,[],'durable-v2'));
  assert.throws(()=>assertInternalProductionQuery(kind,sql,[],'durable-v2'));
  assert.doesNotThrow(()=>assertInternalProductionQuery(kind,sql,[],'durable-v2',true));
  assert.throws(()=>assertTypedRuntimeQuery(kind,sql,['unneeded'],'durable-v2'));
  assert.throws(()=>assertTypedRuntimeQuery(kind==='legal'?'publication':'legal',sql,[],'durable-v2'));
 }
});
