// V85.7C server orchestration candidate. Not a hosted endpoint.
// The port MUST authenticate the bearer, enforce CRM scope and transaction
// isolation, obtain all current source/policy data and generate server IDs.
import {previewMatchingEdit,editableObjectRanges,type AuthorizedEditSnapshot,type EditRequest} from './matchingEditPreview';
import {previewMatching,selectMatchingSettings} from './matchingPolicy';
import {buildMatchingDetail,type LegacyAssessment} from './matchingDetailViewModel';
import type {AssessmentRecord} from './matchingHistory';
type Input=AuthorizedEditSnapshot['input'];
type Scope=Input['scope'];
export type Route=Pick<Scope,'objectId'|'relationId'|'profileId'>;
export type EditState={snapshot:AuthorizedEditSnapshot;profileName:string|null;legacy:LegacyAssessment|null;
 history:readonly AssessmentRecord[];headId:string|null;canWrite:boolean};
type Context={actorId:string;requestId:string;asOf:string};
type Append={expected:EditRequest['expected'];expectedHeadId:string|null;input:Input;context:Context};
export interface EditTransaction {
 context:Context;
 load(route:Route):Promise<EditState>;
 // Atomic compare/append and update of effective exception/judgment state.
 // No structural profile mutation via this method. Returns confirmed readback.
 append(record:Append):Promise<EditState>;
}
export interface MatchingEditPort {
 // Callback completes before commit; throw rolls back. No retry on uncertainty.
 transaction<T>(bearer:string,mode:'read'|'write',fn:(tx:EditTransaction)=>Promise<T>):Promise<T>;
}
const routeEqual=(a:Route,b:Route)=>a.objectId===b.objectId&&a.relationId===b.relationId&&a.profileId===b.profileId;
const nonblank=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=250&&s.trim()===s&&!s.includes('\0');
// JSONB does not preserve key order. Compare semantic JSON, not serialization order.
function canonical(value:unknown):string{
 return JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
  Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
}
function checkRoute(route:Route){
 if(!nonblank(route.objectId)||!nonblank(route.relationId)||(route.profileId!==null&&!nonblank(route.profileId)))throw Error('invalid route');
}
function checkState(s:EditState,route:Route){
 if(!routeEqual(s.snapshot.input.scope,route)||!nonblank(s.snapshot.editRevision)||typeof s.canWrite!=='boolean'||
 (s.headId!==null&&!nonblank(s.headId))||s.history.length>50||
 (s.history[0]?.id??null)!==s.headId)throw Error('invalid scoped state');
}
function checkExpected(s:EditState,expected:EditRequest['expected']){
 const input=s.snapshot.input;
 const settings=selectMatchingSettings(input.policy,input.strategy);
 if(!routeEqual(input.scope,expected.scope)||input.scope.sourceRevision!==expected.scope.sourceRevision||
 input.policy.revision!==expected.policyRevision||settings.settings.revision!==expected.settingsRevision||
 s.snapshot.editRevision!==expected.editRevision)throw Error('stale or foreign edit');
}
function detail(s:EditState,asOf:string,mode:'manual'|'suggestion'){
 const input={...s.snapshot.input,asOf};
 return buildMatchingDetail({scope:input.scope,profileName:s.profileName,mode,legacy:s.legacy,
 preview:previewMatching(input),history:s.history});
}
// Compact direct-edit contract shared by web and future native client.
// The caller never supplies importance, units, facts or a score.
export type DirectChange={kind:'range';criterion:ReturnType<typeof editableObjectRanges>[number]['id'];min:number|null;max:number|null}
 |{kind:'revise_range';criterion:ReturnType<typeof editableObjectRanges>[number]['id'];exceptionId:string;min:number|null;max:number|null}
 |{kind:'withdraw_range';criterion:ReturnType<typeof editableObjectRanges>[number]['id'];exceptionId:string}
 |{kind:'commercial';priority:'hoog'|'normaal'|'laag'|'niet_benaderen'};
export type DirectRequest={expected:EditRequest['expected'];change:DirectChange};
export class MatchingEditService {
 constructor(private readonly port:MatchingEditPort){}
 private session<T>(bearer:string,mode:'read'|'write',fn:(tx:EditTransaction)=>Promise<T>){
  if(typeof bearer!=='string'||!bearer.trim()||bearer.length>8192)throw Error('access denied');
  return this.port.transaction(bearer,mode,fn);
 }
 async read(bearer:string,route:Route,mode:'manual'|'suggestion'){
  checkRoute(route);
  if(mode!=='manual'&&mode!=='suggestion')throw Error('invalid view mode');
  return this.session(bearer,'read',async tx=>{
   const s=await tx.load(route);checkState(s,route);
   const p=s.snapshot.input.policy;
   return {detail:detail(s,tx.context.asOf,mode),canWrite:s.canWrite,expected:{scope:s.snapshot.input.scope,
    policyRevision:p.revision,settingsRevision:selectMatchingSettings(p,s.snapshot.input.strategy).settings.revision,editRevision:s.snapshot.editRevision}};
  });
 }
 // Direct editor: detail and writable fields from ONE authorized transaction.
 // No client-provided facts, policy, permissions or score.
 async editor(bearer:string,route:Route,mode:'manual'|'suggestion'){
  checkRoute(route);
  if(mode!=='manual'&&mode!=='suggestion')throw Error('invalid view mode');
  return this.session(bearer,'read',async tx=>{
   const s=await tx.load(route);checkState(s,route);
   const p=s.snapshot.input.policy;
   return {detail:detail(s,tx.context.asOf,mode),canWrite:s.canWrite,
    ranges:s.canWrite?editableObjectRanges(s.snapshot):[],
    expected:{scope:s.snapshot.input.scope,policyRevision:p.revision,
     settingsRevision:selectMatchingSettings(p,s.snapshot.input.strategy).settings.revision,editRevision:s.snapshot.editRevision}};
  });
 }
 async preview(bearer:string,request:EditRequest){
  const route=request.expected.scope;checkRoute(route);
  return this.session(bearer,'read',async tx=>{
   const s=await tx.load(route);checkState(s,route);checkExpected(s,request.expected);
   if(!s.canWrite)throw Error('edit access denied');
   return previewMatchingEdit(s.snapshot,request,tx.context);
  });
 }
 async commit(bearer:string,request:EditRequest){
  if(!request||Object.keys(request).sort().join(',')!=='change,expected')throw Error('invalid request fields');
  // Structural changes belong to existing CRM editor; never patch from here.
  if(request.change.kind==='profile')throw Error('use existing search profile editor');
  return this.commitAuthorized(bearer,request.expected,()=>request.change);
 }
 async commitDirect(bearer:string,request:DirectRequest){
  return this.commitAuthorized(bearer,request.expected,s=>{
   const change=request.change;
   if(change.kind==='commercial'){
    if(!['hoog','normaal','laag','niet_benaderen'].includes(change.priority)||s.snapshot.input.judgment?.priority===change.priority)throw Error('invalid or unchanged priority');
    return {kind:'commercial',priority:change.priority};
   }
   if(change.kind!=='range'&&change.kind!=='revise_range'&&change.kind!=='withdraw_range')throw Error('invalid direct change');
   const r=editableObjectRanges(s.snapshot).find(v=>v.id===change.criterion);
   if(!r||(change.kind==='range'?r.exceptionId!==undefined:!r.exceptionId||r.exceptionId!==change.exceptionId))throw Error('exception changed');
   if(change.kind==='withdraw_range')return {kind:'withdraw_exception',criterion:r.id,exceptionId:change.exceptionId};
   const valid=(v:unknown)=>v===null||(typeof v==='number'&&Number.isFinite(v));
   if(!r||!valid(change.min)||!valid(change.max)||(change.min===null&&change.max===null)||
      (change.min!==null&&change.max!==null&&change.min>change.max)||
      (change.min===r.min&&change.max===r.max))throw Error('invalid or unchanged range');
   const replacement={id:r.id,importance:r.importance as 'hard'|'voorkeur',condition:{kind:'number' as const,unit:r.unit,...(change.min===null?{}:{min:change.min}),...(change.max===null?{}:{max:change.max})}};
   return change.kind==='revise_range'?{kind:'revise_exception',criterion:r.id,exceptionId:change.exceptionId,replacement}:{kind:'exception',criterion:r.id,replacement};
  });
 }
 private async commitAuthorized(bearer:string,expected:EditRequest['expected'],derive:(s:EditState)=>EditRequest['change']){
  const route=expected.scope;checkRoute(route);
  return this.session(bearer,'write',async tx=>{
   const s=await tx.load(route);checkState(s,route);checkExpected(s,expected);
   if(!s.canWrite)throw Error('edit access denied');
   const request:EditRequest={expected,change:derive(s)};
   const p=previewMatchingEdit(s.snapshot,request,tx.context);
   const next:Input=structuredClone({...s.snapshot.input,asOf:tx.context.asOf});
   if(request.change.kind==='exception'){
    const e=p.after.applied.find(e=>e.id===tx.context.requestId);
    if(!e)throw Error('only active confirmed exceptions can be saved here');
    next.exceptions=[...next.exceptions,e];
   }else if(request.change.kind==='revise_exception'){
    const e=p.after.applied.find(e=>e.id===tx.context.requestId);
    if(!e)throw Error('missing revised exception');
    const previous=request.change.exceptionId;
    next.exceptions=next.exceptions.map(old=>old.id===previous?e:old);
   }else if(request.change.kind==='withdraw_exception'){
    const previous=request.change.exceptionId;
    next.exceptions=next.exceptions.filter(old=>old.id!==previous);
   }else if(request.change.kind==='commercial'){
    if(!p.after.judgment)throw Error('missing judgment');
    next.judgment=p.after.judgment;
   }else throw Error('unsupported write');
   const saved=await tx.append({expected:request.expected,expectedHeadId:s.headId,input:next,context:tx.context});
   checkState(saved,route);
   const h=saved.history[0];
   if(!saved.canWrite||saved.snapshot.editRevision===s.snapshot.editRevision||saved.headId!==tx.context.requestId||
    !h||h.previousId!==s.headId||h.actorId!==tx.context.actorId||h.recordedAt!==tx.context.asOf||
    saved.snapshot.input.scope.sourceRevision!==next.scope.sourceRevision||saved.snapshot.input.policy.revision!==next.policy.revision||
    canonical(h.input)!==canonical(next)||canonical({...saved.snapshot.input,asOf:tx.context.asOf})!==canonical(next)||
    canonical(h.result)!==canonical(p.after)||
    canonical(previewMatching({...saved.snapshot.input,asOf:tx.context.asOf}))!==canonical(p.after))
    throw Error('unconfirmed write receipt');
   return {recordId:h.id,detail:detail(saved,tx.context.asOf,'manual'),editRevision:saved.snapshot.editRevision,persisted:true as const};
  });
 }
 // Existing editor must save through its own authorized path. On close,
 // call read again; never infer a successful save from a close callback.
}
