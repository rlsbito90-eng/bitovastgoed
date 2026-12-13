import {describe,it,expect} from 'vitest';
import {projectNativeAuthorizedMatching} from './matchingNativeScopedRead';
import {createV2CommandService} from './matchingV2CommandService';
import {createMatchingSnapshotTicket} from './matchingSnapshotTicket';
import fixture from './fixtures/native-v2-staging.json';
const actor='10000000-0000-4000-8000-000000000001',workspace='10000000-0000-4000-8000-000000000002',session='10000000-0000-4000-8000-000000000003',snapshot='10000000-0000-4000-8000-000000000004';
function make(index=0){const c=structuredClone(fixture.cases[index]);c.source.base.actor=actor;return {identity:{account:actor,workspace,session},revision:workspace,objectId:c.object,authorizedRelations:c.permittedRelations,source:c.source,policy:structuredClone(fixture.policy)};}
describe('Shared native matching stage projection',()=>{
 it('runs the same engine as the web coordinator on the approved fictional dataset',async()=>{
  for(const i of [0,1]){
   const f=make(i),native=await projectNativeAuthorizedMatching(f,f.objectId,snapshot);
   const db={transaction:async(_bearer,mode,fn)=>{expect(mode).toBe('read');return fn({role:'authenticated',isolation:'serializable',context:{actorId:actor,requestId:snapshot,asOf:'2026-12-13T00:00:00.000Z'},sessionId:session,queryV2Source:async()=>({base:f.source.base,extended:f.source}),readV2Weights:async()=>f.policy});}};
   const ticket=createMatchingSnapshotTicket(Uint8Array.from({length:32},(_,i)=>i),'native-fixture');
   const web=await createV2CommandService(db,ticket,true,false)('fixture-only',{action:'read',query:{object_id:f.objectId,page:1,snapshot_id:null}});
   const {snapshot_id:_a,...n}=native.page,{snapshot_id:_b,...w}=web;
   expect(n).toEqual(w);expect(n.rows.every(r=>f.authorizedRelations.includes(r.relation_id))).toBe(true);
   expect(n.rows.some(r=>r.relation_id===f.source.base.object[0].verkoper_relatie_id)).toBe(false);
  }
 });
 it('rejects a foreign actor and object',async()=>{const f=make();await expect(projectNativeAuthorizedMatching({...f,identity:{...f.identity,account:workspace}},f.objectId,snapshot)).rejects.toThrow();await expect(projectNativeAuthorizedMatching(f,make(1).objectId,snapshot)).rejects.toThrow();});
 it('rejects incomplete or additional source relations before ranking',async()=>{const f=make();await expect(projectNativeAuthorizedMatching({...f,authorizedRelations:[f.authorizedRelations[0]]},f.objectId,snapshot)).rejects.toThrow();await expect(projectNativeAuthorizedMatching({...f,authorizedRelations:[...f.authorizedRelations,make(1).authorizedRelations[0]]},f.objectId,snapshot)).rejects.toThrow();});
 it('rejects missing policy, incorrect weight sum, and foreign linked data',async()=>{const f=make();await expect(projectNativeAuthorizedMatching({...f,policy:null},f.objectId,snapshot)).rejects.toThrow();await expect(projectNativeAuthorizedMatching({...f,policy:{...f.policy,weights:{...f.policy.weights,locatie:31}}},f.objectId,snapshot)).rejects.toThrow();const b=f.source.base;b.linked=[{id:snapshot,object_id:f.objectId,pipeline_fase:'match_gevonden',relatie_id:make(1).authorizedRelations[0],soft_deleted_at:null}];b.counts.linked=1;await expect(projectNativeAuthorizedMatching(f,f.objectId,snapshot)).rejects.toThrow();});
});

describe('V2 historical policy read authorization',()=>{
 const historicalId='10000000-0000-4000-8000-000000000005';
 const historic={revision:historicalId,previous_revision:null,restored_from:null,weights:{...fixture.policy.weights,locatie:25,aanvullend:10}};
 function historyService(admin=true){
  const f=make(),reads=[];
  const svc=createV2CommandService({transaction:async(_bearer,mode,fn)=>{expect(mode).toBe('read');return fn({role:'authenticated',isolation:'serializable',context:{actorId:actor,requestId:snapshot,asOf:'2026-12-13T00:00:00.000Z'},sessionId:session,queryV2Source:async()=>({base:f.source.base,extended:f.source}),readV2Weights:async()=>f.policy,rankingAdminAllowed:async()=>admin,readV2WeightVersion:async id=>{reads.push(id);return historic;}});}},createMatchingSnapshotTicket(Uint8Array.from({length:32},(_,i)=>i),'history-fixture'),true,false);
  return {svc,reads,query:{object_id:f.objectId,revision:historicalId,expected_policy:f.policy.revision}};
 }
 it('returns exact historical policy only within current authorized scope',async()=>{const f=historyService();expect(await f.svc('fixture-only',{action:'weight_version',query:f.query})).toEqual({policy:historic,expected_policy:f.query.expected_policy});expect(f.reads).toEqual([historicalId]);});
 it('denies non-admin, stale head, current version or extra arguments before historical read',async()=>{
  const denied=historyService(false);await expect(denied.svc('fixture-only',{action:'weight_version',query:denied.query})).rejects.toThrow('ranking history denied');expect(denied.reads).toEqual([]);
  const f=historyService();for(const q of [{...f.query,expected_policy:workspace},{...f.query,revision:f.query.expected_policy},{...f.query,weights:historic.weights}])await expect(f.svc('fixture-only',{action:'weight_version',query:q})).rejects.toThrow();expect(f.reads).toEqual([]);
 });
});
