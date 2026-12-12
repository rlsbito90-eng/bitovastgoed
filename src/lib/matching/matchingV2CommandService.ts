// V2 transaction coordinator, not routed or activated. Requires durable
// per-environment ticket signing key and real restricted transaction adapter.
import type {AuthorizedMatchingDatabase} from './matchingCRMEditPort';
import {decodeExtendedMatchingSource,compareRecordedSupplemental} from './matchingExtendedHttpsSource';
import {sourceRevision,uuid} from './matchingSourceAdapter';
import {bepaalObjectAanbiederRelaties} from './objectAanbiederUitsluiting';
import {validatePreviewWeights} from './bitoStandardScoringReview.mjs';
import {MatchingReadService,MatchingDenied,MatchingStale} from './matchingReadService';
import type {MatchingSnapshotTicket} from './matchingSnapshotTicket';
import {previewV2Decision,previewV2Correction} from './matchingV2WorkflowPreview';
import {beoordeelHandmatigGeselecteerdeRelatie} from './objectCandidateReadModel';
import {maakKandidaatConcept} from './rolMandaatAdapter';
import {maakEenduidigePersoonIndex,vindDubbelePersoonSelecties} from '@/lib/relaties/ondernemingsKoppelingen';
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,s:string)=>Object.keys(x).sort().join(',')===s.split(',').sort().join(',');
const eq=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function createV2CommandService(db:AuthorizedMatchingDatabase,ticket:MatchingSnapshotTicket,enabled=false){
 return async(bearer:string,raw:unknown)=>{
  if(!enabled)throw new MatchingDenied('V2 commands closed');
  if(!obj(raw)||!exact(raw,'action,query')||!obj(raw.query))throw new MatchingStale('invalid command');
  const q=raw.query,action=raw.action;
  if(!uuid(q.object_id)||!['settings','prepare_weights','commit_weights','prepare_link','commit_link','prepare_decisions','commit_decisions','preview_correction'].includes(String(action)))throw new MatchingStale('invalid command');
  const id=q.object_id,commit=String(action).startsWith('commit_');
  return db.transaction(bearer,commit?'write':'read',async tx=>{
   if(tx.role!=='authenticated'||tx.isolation!=='serializable'||!uuid(tx.context.actorId)||!uuid(tx.sessionId)||!tx.queryV2Source||!tx.readV2Weights)throw new MatchingDenied('transaction unavailable');
   const {base,extended}=await tx.queryV2Source(id);
   const v=decodeExtendedMatchingSource(extended,id),source=v.source;
   if(source.actor!==tx.context.actorId)throw new MatchingDenied('actor changed');
   const policy=await tx.readV2Weights();
   source.input={...source.input,weightedReview:true,previewWeights:policy.weights,supplementalReview:new Map([...v.profiles].map(([p,profile])=>[p,compareRecordedSupplemental(v.object,profile)])),excludedSellerRelations:bepaalObjectAanbiederRelaties(source.input.object,source.input.relaties,source.contacts)};
   const baseRevision=await sourceRevision(base),revision=await sourceRevision({extended,policy});
   const scope=async(purpose:string,payload:unknown)=>({userId:tx.context.actorId,objectId:id,revision:await sourceRevision({purpose,session:tx.sessionId,revision,payload})});
   const confirm=async(purpose:string,payload:unknown)=>{
    const binding=await scope(purpose,payload);
    if(!commit)return ticket.issue(binding,Date.now());
    if(q.confirmed!==true||typeof q.ticket!=='string'||await ticket.verify(q.ticket,binding,Date.now())===null)throw new MatchingStale('confirmation expired or changed');
    return null;
   };
   const fields=(s:string)=>exact(q,commit?s+',ticket,confirmed':s);
   if(action==='settings'){if(!exact(q,'object_id'))throw new MatchingStale('invalid settings request');return {policy,can_write:!!tx.activateV2Weights&&!!tx.rankingAdminAllowed&&await tx.rankingAdminAllowed()};}
   if(action==='prepare_weights'||action==='commit_weights'){
    if(!fields('object_id,weights,reason,restored_from,expected_policy')||q.expected_policy!==policy.revision||typeof q.reason!=='string'||!q.reason.trim()||q.reason.length>1000||q.reason.includes('\0')||!(q.restored_from===null||uuid(q.restored_from))||!tx.rankingAdminAllowed||!await tx.rankingAdminAllowed())throw new MatchingDenied('ranking administration denied');
    const weights=validatePreviewWeights(q.weights),restored=q.restored_from as string|null;
    if(eq(weights,policy.weights))throw new MatchingStale('no change');
    if(restored!==null&&(!tx.readV2WeightVersion||!eq(weights,(await tx.readV2WeightVersion(restored)).weights)))throw new MatchingStale('restore changed');
    const payload={expected:policy.revision,weights,reason:q.reason.trim(),restoredFrom:restored};
    const confirmation=await confirm('weights',payload);
    if(commit){if(!tx.activateV2Weights)throw new MatchingDenied('write closed');return {outcome:'confirmed',policy:await tx.activateV2Weights(payload)};}
    const access={userId:source.actor,scopeRevision:revision},s={...source,scopeRevision:revision};
    const simulation=await new MatchingReadService({readAuthorized:async()=>({access,source:s}),authorize:async()=>access,readComplete:async()=>s,newId:()=>tx.context.requestId,now:()=>Date.now()}).simulateWeights(bearer,{object_id:id,weights});
    return {...simulation,expected_policy:policy.revision,global_effect:true,...confirmation,write_enabled:!!tx.activateV2Weights};
   }
   if(action==='preview_correction')return previewV2Correction(source,q,revision);
   if(action==='prepare_decisions'||action==='commit_decisions'){
    if(!fields('object_id,relation_ids,status,reason'))throw new MatchingStale('invalid decisions');
    const p=previewV2Decision(source,{object_id:id,relation_ids:q.relation_ids,status:q.status,reason:q.reason},revision);
    const confirmation=await confirm('decisions',p);
    if(commit){if(!tx.decideCandidates)throw new MatchingDenied('write closed');return tx.decideCandidates({objectId:id,relationIds:p.relation_ids,revision:baseRevision,status:p.status as 'interessant'|'afgewezen',reason:p.reason as string|null});}
    return {...p,...confirmation,write_enabled:!!tx.decideCandidates};
   }
   if(!fields('object_id,relation_id,profile_id,manual_override,shared_relations')||!uuid(q.relation_id)||!(q.profile_id===null||uuid(q.profile_id))||typeof q.manual_override!=='boolean'||!Array.isArray(q.shared_relations)||q.shared_relations.length>200||!q.shared_relations.every(uuid)||new Set(q.shared_relations).size!==q.shared_relations.length)throw new MatchingStale('invalid link');
   const relation=q.relation_id,profile=q.profile_id as string|null;
   const a=beoordeelHandmatigGeselecteerdeRelatie(source.input,source.criteria,relation);
   const m=a.beoordeling,r=m?.financieleRoutes.find(r=>r.route.zoekprofielId===profile);
   if(!m||!r||a.reedsGekoppeld||a.besluit==='afgewezen'||source.input.excludedSellerRelations?.has(relation))throw new MatchingStale('candidate changed');
   const h=maakKandidaatConcept(source.input.object,m,r.route.key,{handmatigeAfwijking:true});
   const shared=[...new Set(vindDubbelePersoonSelecties([relation],source.activeLinked,maakEenduidigePersoonIndex(source.contacts)).flat().filter(i=>i!==relation))].sort();
   if(!h.ok||shared.length>200||shared.some(i=>!source.names.has(i))||q.manual_override!==(r.route.kwalificatie==='afwijkend')||!eq([...q.shared_relations].sort(),shared))throw new MatchingStale('link review changed');
   const payload={objectId:id,relationId:relation,profileId:profile,revision:baseRevision,sharedRelations:shared};
   const confirmation=await confirm('link',{...payload,manual_override:q.manual_override});
   if(commit){if(!tx.linkCandidate)throw new MatchingDenied('write closed');return tx.linkCandidate(payload);}
   return {...payload,...confirmation,write_enabled:!!tx.linkCandidate,read_only:true,controls:h.concept.controles};
  });
 };
}
