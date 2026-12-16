import test from 'node:test';
import assert from 'node:assert/strict';
import {TYPED_RUNTIME_SQL,assertTypedRuntimeQuery,PILOT_DOCUMENT_REVIEW_APPROVED} from './production-typed-runtime-queries.mjs';
import {assertInternalProductionQuery} from './production-internal-db.mjs';
const actor='20000000-0000-4000-8000-000000000001',session='20000000-0000-4000-8000-000000000002',snapshot='20000000-0000-4000-8000-000000000003';
const args=c=>[actor,session,JSON.stringify(c)];
const review={actie:'beoordeling_registreren',key:'platform_nda_nl',expectedRevision:2,reviewer:'Fictieve beoordelaar',reviewReference:'Fictieve referentie'};
test('pilot permits only explicit five-document commands at the exact pinned internal release',()=>{
 assert.equal(PILOT_DOCUMENT_REVIEW_APPROVED,true);
 for(const cmd of [review,{...review,key:'privacy_notice_nl'},{actie:'goedkeuren',key:'buyer_fee_nl',expectedRevision:1},{actie:'vrijgeven',key:'terms_of_use_nl',expectedRevision:2,snapshotId:snapshot,expectedReleaseId:null,bevestigd:true}]){
  assert.doesNotThrow(()=>assertTypedRuntimeQuery('legal',TYPED_RUNTIME_SQL.documentReview,args(cmd),'durable-v2'));
  assert.throws(()=>assertInternalProductionQuery('legal',TYPED_RUNTIME_SQL.documentReview,args(cmd),'durable-v2'));
  assert.doesNotThrow(()=>assertInternalProductionQuery('legal',TYPED_RUNTIME_SQL.documentReview,args(cmd),'durable-v2',true));
 }
 for(const cmd of [{...review,key:'seller_fee_nl'},{...review,reviewer:''},{...review,expectedRevision:0},{...review,extra:true},{...review,actie:'activeren'},{actie:'vrijgeven',key:'buyer_fee_nl',expectedRevision:1,snapshotId:snapshot,expectedReleaseId:null,bevestigd:false}])assert.throws(()=>assertTypedRuntimeQuery('legal',TYPED_RUNTIME_SQL.documentReview,args(cmd),'durable-v2'));
 assert.throws(()=>assertTypedRuntimeQuery('publication',TYPED_RUNTIME_SQL.documentReview,args(review),'durable-v2'));
 assert.throws(()=>assertTypedRuntimeQuery('legal',TYPED_RUNTIME_SQL.documentReview,[actor,null,args(review)[2]],'durable-v2'));
});
