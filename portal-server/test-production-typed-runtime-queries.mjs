import test from 'node:test';
import assert from 'node:assert/strict';
import {TYPED_RUNTIME_PRODUCTION_APPROVED,TYPED_RUNTIME_SQL,assertTypedRuntimeQuery} from './production-typed-runtime-queries.mjs';
import {assertInternalProductionQuery} from './production-internal-db.mjs';
const a='20000000-0000-4000-8000-000000000001',s='20000000-0000-4000-8000-000000000002',o='20000000-0000-4000-8000-000000000003',p='20000000-0000-4000-8000-000000000004';
const config=[a,s,JSON.stringify({actie:'lezen',objectId:o,publicationId:p})];
const publication=[a,s,o,JSON.stringify({actie:'publiceren',objectId:o,id:p,expectedRevision:5,expectedConfigRevision:1})];
test('closed production gate cannot be bypassed by valid new query',()=>{
 assert.equal(TYPED_RUNTIME_PRODUCTION_APPROVED,false);
 for(const [kind,sql,values] of [['legal',TYPED_RUNTIME_SQL.config,config],['publication',TYPED_RUNTIME_SQL.publication,publication]]){
  assert.doesNotThrow(()=>assertTypedRuntimeQuery(kind,sql,values,'durable-v2'));
  assert.throws(()=>assertInternalProductionQuery(kind,sql,values,'durable-v2'));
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
