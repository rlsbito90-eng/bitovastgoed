import {describe,it,expect} from 'vitest';
import {createHash} from 'node:crypto';
import {PRIVACY_NOTICE_CANDIDATE,PRIVACY_NOTICE_CANDIDATE_SHA256} from './privacyNoticeCandidate';
import {unresolvedDraftFields} from './legalDraftBundle';
import {assertTypedRuntimeQuery,TYPED_RUNTIME_SQL,PILOT_DOCUMENT_KEYS} from '../../../portal-server/production-typed-runtime-queries.mjs';
import {assertInternalProductionQuery} from '../../../portal-server/production-internal-db.mjs';

describe('hash-pinned privacy notice release boundary',()=>{
 const actor='20000000-0000-4000-8000-000000000001',session='20000000-0000-4000-8000-000000000002',snapshot='20000000-0000-4000-8000-000000000003';
 const base={key:'privacy_notice_nl',expectedRevision:2};
 const params=(c:unknown)=>[actor,session,JSON.stringify(c)];
 it('restores exactly the existing database-pinned candidate with no placeholders',()=>{
  expect(PRIVACY_NOTICE_CANDIDATE_SHA256).toBe('a47b585970563de8788db75108d712dd0fb6cb5f97fd44ebb4d30ddd7244c972');
  expect(createHash('sha256').update(PRIVACY_NOTICE_CANDIDATE,'utf8').digest('hex')).toBe(PRIVACY_NOTICE_CANDIDATE_SHA256);
  expect(unresolvedDraftFields(PRIVACY_NOTICE_CANDIDATE)).toEqual([]);
  expect(PRIVACY_NOTICE_CANDIDATE).not.toMatch(/[\[\]{}]/);
  expect(PILOT_DOCUMENT_KEYS).toContain('privacy_notice_nl');
 });
 it('allows only the fixed legal commands through the separately enabled typed port',()=>{
  for(const cmd of [
   {...base,actie:'beoordeling_registreren',reviewer:'Beoordelaar',reviewReference:'Inhoudelijke review'},
   {...base,actie:'goedkeuren'},
   {...base,actie:'vrijgeven',snapshotId:snapshot,expectedReleaseId:null,bevestigd:true}
  ]){
   expect(()=>assertTypedRuntimeQuery('legal',TYPED_RUNTIME_SQL.documentReview,params(cmd),'durable-v2')).not.toThrow();
   expect(()=>assertInternalProductionQuery('legal',TYPED_RUNTIME_SQL.documentReview,params(cmd),'durable-v2')).toThrow();
   expect(()=>assertInternalProductionQuery('legal',TYPED_RUNTIME_SQL.documentReview,params(cmd),'durable-v2',true)).not.toThrow();
   expect(()=>assertTypedRuntimeQuery('publication',TYPED_RUNTIME_SQL.documentReview,params(cmd),'durable-v2')).toThrow();
  }
  for(const cmd of [
   {...base,actie:'vrijgeven',snapshotId:snapshot,expectedReleaseId:null,bevestigd:false},
   {...base,actie:'goedkeuren',expectedRevision:0},
   {...base,actie:'goedkeuren',key:'seller_fee_nl'},
   {...base,actie:'goedkeuren',text:'arbitrary replacement'},
   {...base,actie:'opslaan'}
  ])expect(()=>assertTypedRuntimeQuery('legal',TYPED_RUNTIME_SQL.documentReview,params(cmd),'durable-v2')).toThrow();
 });
});
