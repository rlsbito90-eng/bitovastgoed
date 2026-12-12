// V85.5: persistence contract and isolated in-memory acceptance adapter.
// Production requires server-owned authorization, transactional storage and
// immutable revision identities. Never expose this adapter as a live endpoint.
import {previewMatching,selectMatchingSettings,type Policy} from './matchingPolicy';
type PreviewInput=Parameters<typeof previewMatching>[0];
type PreviewResult=ReturnType<typeof previewMatching>;
export type AssessmentRecord={
 id:string;actorId:string;recordedAt:string;previousId:string|null;
 engine:'v85-preview-v1';input:PreviewInput;result:PreviewResult;
};
export interface MatchingHistoryStore {
 appendPolicy(policy:Policy,expectedRevision:string|null):void;
 activePolicy():Policy|null;
 readPolicy(revision:string):Policy|null;
 appendAssessment(record:{id:string;actorId:string;expectedPreviousId:string|null;input:Omit<PreviewInput,'policy'>;expectedPolicyRevision:string}):AssessmentRecord;
 history(scope:Pick<PreviewInput['scope'],'objectId'|'relationId'|'profileId'>):AssessmentRecord[];
}
const copy=<T>(value:T):T=>structuredClone(value);
const valid=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=250&&s.trim()===s&&!s.includes('\0');
const key=(s:Pick<PreviewInput['scope'],'objectId'|'relationId'|'profileId'>)=>{
 if(!valid(s.objectId)||!valid(s.relationId)||(s.profileId!==null&&!valid(s.profileId)))throw Error('invalid history scope');
 return JSON.stringify([s.objectId,s.relationId,s.profileId]);
};
// Fixture only. All operations synchronous so the simulated compare-and-append
// is atomic in a single JS process. Not durable and not safe across processes.
export class FixtureMatchingHistory implements MatchingHistoryStore {
 private readonly policies=new Map<string,Policy>();
 private current:string|null=null;
 private readonly records=new Map<string,AssessmentRecord>();
 private readonly byScope=new Map<string,string[]>();
 appendPolicy(policy:Policy,expectedRevision:string|null){
  selectMatchingSettings(policy,null);
  if(this.current!==expectedRevision||this.policies.has(policy.revision))throw Error('stale or duplicate policy');
  this.policies.set(policy.revision,copy(policy));this.current=policy.revision;
 }
 activePolicy(){return this.current===null?null:this.readPolicy(this.current);}
 readPolicy(revision:string){const p=this.policies.get(revision);return p?copy(p):null;}
 appendAssessment(request:Parameters<MatchingHistoryStore['appendAssessment']>[0]):AssessmentRecord {
  if(!valid(request.id)||!valid(request.actorId)||this.records.has(request.id))throw Error('invalid or duplicate assessment');
  const policy=this.activePolicy();
  if(!policy||policy.revision!==request.expectedPolicyRevision)throw Error('stale policy');
  const scopeKey=key(request.input.scope),ids=this.byScope.get(scopeKey)??[];
  const previous=ids.at(-1)??null;
  if(previous!==request.expectedPreviousId)throw Error('stale assessment');
  if(previous!==null&&Date.parse(request.input.asOf)<Date.parse(this.records.get(previous)!.recordedAt))throw Error('older assessment');
  const input:PreviewInput=copy({...request.input,policy});
  const result=previewMatching(input);
  const record:AssessmentRecord={id:request.id,actorId:request.actorId,recordedAt:input.asOf,previousId:previous,
   engine:'v85-preview-v1',input,result};
  // Serialize/clone all inputs, not just percentages, for historical replay.
  this.records.set(record.id,copy(record));this.byScope.set(scopeKey,[...ids,record.id]);
  return copy(record);
 }
 history(scope:Parameters<MatchingHistoryStore['history']>[0]){
  return (this.byScope.get(key(scope))??[]).map(id=>copy(this.records.get(id)!));
 }
}
