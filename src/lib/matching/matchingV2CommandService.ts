// V2 transaction coordinator, not routed or activated. Requires durable
// per-environment ticket signing key and real restricted transaction adapter.
import type {AuthorizedMatchingDatabase} from './matchingCRMEditPort';
import {decodeExtendedMatchingSource,compareRecordedSupplemental} from './matchingExtendedHttpsSource';
import {sourceRevision,uuid} from './matchingSourceAdapter';
import {bepaalObjectAanbiederRelaties} from './objectAanbiederUitsluiting';
import {validatePreviewWeights} from './bitoStandardScoringReview.mjs';
import {MatchingReadService,MatchingDenied,MatchingStale} from './matchingReadService';
import type {MatchingSnapshotTicket} from './matchingSnapshotTicket';
import {correctionKey,type V2Correction} from './matchingV2CorrectionOverlay';
import {previewV2Decision,previewV2Correction} from './matchingV2WorkflowPreview';
import {beoordeelHandmatigGeselecteerdeRelatie} from './objectCandidateReadModel';
import {maakKandidaatConcept} from './rolMandaatAdapter';
import {maakEenduidigePersoonIndex,vindDubbelePersoonSelecties} from '@/lib/relaties/ondernemingsKoppelingen';
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,s:string)=>Object.keys(x).sort().join(',')===s.split(',').sort().join(',');
const eq=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function createV2CommandService(db:AuthorizedMatchingDatabase,ticket:MatchingSnapshotTicket,enabled=false,writeEnabled=false){
 return async(bearer:string,raw:unknown)=>{
  if(!enabled)throw new MatchingDenied('V2 commands closed');
  if(!obj(raw)||!exact(raw,'action,query')||!obj(raw.query))throw new MatchingStale('invalid command');
  const q=raw.query,action=raw.action;
  if(!uuid(q.object_id)||!['read','assess','simulate_weights','settings','weight_version','prepare_weights','commit_weights','prepare_link','commit_link','prepare_decisions','commit_decisions','preview_correction','prepare_correction','commit_correction'].includes(String(action)))throw new MatchingStale('invalid command');
  const id=q.object_id,commit=String(action).startsWith('commit_');
  if(commit&&!writeEnabled)throw new MatchingDenied('V2 writes closed');
  return db.transaction(bearer,commit?'write':'read',async tx=>{
   if(tx.role!=='authenticated'||tx.isolation!=='serializable'||!uuid(tx.context.actorId)||!uuid(tx.sessionId)||!tx.queryV2Source||!tx.readV2Weights)throw new MatchingDenied('transaction unavailable');
   const {base,extended}=await tx.queryV2Source(id);
   const v=decodeExtendedMatchingSource(extended,id),source=v.source;
   if(source.actor!==tx.context.actorId)throw new MatchingDenied('actor changed');
   const policy=await tx.readV2Weights();
   source.input={...source.input,weightedReview:true,previewWeights:policy.weights,supplementalReview:new Map([...v.profiles].map(([p,profile])=>[p,compareRecordedSupplemental(v.object,profile)])),excludedSellerRelations:bepaalObjectAanbiederRelaties(source.input.object,source.input.relaties,source.contacts)};
   const baseRevision=await sourceRevision(base),evidenceRevision=await sourceRevision({extended,policy});
   const eligible=source.input.relaties.filter(r=>!r.softDeletedAt&&!source.input.excludedSellerRelations?.has(r.id));
   const eligibleIds=new Set(eligible.map(r=>r.id));
   const allowed=new Set([...eligible.map(r=>correctionKey(r.id,null)),...source.input.zoekprofielen.filter(p=>eligibleIds.has(p.relatieId)).map(p=>correctionKey(p.relatieId,p.id))]);
   const heads=tx.readV2Corrections?await tx.readV2Corrections(id,allowed):new Map<string,V2Correction>();
   source.input.correctionContext={actorId:tx.context.actorId,policyRevision:policy.revision,sourceRevision:evidenceRevision,heads};
   const revision=await sourceRevision({evidenceRevision,heads:[...heads.values()].sort((a,b)=>a.id.localeCompare(b.id))});
   const scope=async(purpose:string,payload:unknown)=>({userId:tx.context.actorId,objectId:id,revision:await sourceRevision({purpose,session:tx.sessionId,revision,payload})});
   const confirm=async(purpose:string,payload:unknown)=>{
    const binding=await scope(purpose,payload);
    if(!commit){const issued=await ticket.issue(binding,Date.now());return {ticket:issued.id,expires:issued.expires};}
    if(q.confirmed!==true||typeof q.ticket!=='string'||await ticket.verify(q.ticket,binding,Date.now())===null)throw new MatchingStale('confirmation expired or changed');
    return null;
   };
   const fields=(s:string)=>exact(q,commit?s+',ticket,confirmed':s);
   // All read and write preparation requests use the same policy and source
   // inside the verified SERIALIZABLE transaction. No client supplied policy.
   const access={userId:source.actor,scopeRevision:revision},s={...source,scopeRevision:revision};
   const service=new MatchingReadService({readAuthorized:async()=>({access,source:s}),authorize:async()=>access,readComplete:async()=>s,newId:()=>tx.context.requestId,now:()=>Date.now()},ticket);
   if(action==='read'||action==='assess'){
    const result=action==='read'?await service.read(bearer,q):await service.assess(bearer,q);
    const key=action==='read'?'rows':'routes';
    const resultObject=result as unknown as Record<string,unknown>;
    const entries=resultObject[key];
    if(!Array.isArray(entries))throw new MatchingStale('invalid directory');
    const response={...result,source_version:'v2',policy_revision:policy.revision,active_weights:policy.weights,[key]:entries.map(row=>{
     if(!obj(row))throw new MatchingStale('invalid directory row');
     const p=row.profile_id===null?undefined:v.profiles.get(String(row.profile_id));
     const relationId=action==='read'?row.relation_id:resultObject.relation_id;
     if(row.profile_id!==null&&(!p||p.relatie_id!==relationId))throw new MatchingStale('invalid extended scope');
     return {...row,supplemental_review:compareRecordedSupplemental(v.object,p)};
    })};
    if(new TextEncoder().encode(JSON.stringify(response)).byteLength>1048576)throw new MatchingStale('response too large');
    return response;
   }
   if(action==='simulate_weights')return service.simulateWeights(bearer,q);
   if(action==='settings'){if(!exact(q,'object_id'))throw new MatchingStale('invalid settings request');return {policy,can_write:writeEnabled&&!!tx.activateV2Weights&&!!tx.rankingAdminAllowed&&await tx.rankingAdminAllowed()};}
   // History is a restricted read; no caller-supplied policy may bypass the current head.
   if(action==='weight_version'){
    if(!exact(q,'object_id,revision,expected_policy')||!uuid(q.revision)||q.expected_policy!==policy.revision||q.revision===policy.revision)throw new MatchingStale('invalid or stale history request');
    if(!tx.rankingAdminAllowed||!await tx.rankingAdminAllowed()||!tx.readV2WeightVersion)throw new MatchingDenied('ranking history denied');
    const historical=await tx.readV2WeightVersion(q.revision);
    if(historical.revision!==q.revision||historical.previous_revision===historical.revision)throw new MatchingStale('invalid historical version');
    return {policy:historical,expected_policy:policy.revision};
   }
   if(action==='prepare_weights'||action==='commit_weights'){
    if(!fields('object_id,weights,reason,restored_from,expected_policy')||q.expected_policy!==policy.revision||typeof q.reason!=='string'||!q.reason.trim()||q.reason.length>1000||q.reason.includes('\0')||!(q.restored_from===null||uuid(q.restored_from))||!tx.rankingAdminAllowed||!await tx.rankingAdminAllowed())throw new MatchingDenied('ranking administration denied');
    const weights=validatePreviewWeights(q.weights),restored=q.restored_from as string|null;
    if(eq(weights,policy.weights))throw new MatchingStale('no change');
    if(restored!==null&&(!tx.readV2WeightVersion||!eq(weights,(await tx.readV2WeightVersion(restored)).weights)))throw new MatchingStale('restore changed');
    const payload={expected:policy.revision,weights,reason:q.reason.trim(),restoredFrom:restored};
    const confirmation=await confirm('weights',payload);
    if(commit){if(!tx.activateV2Weights)throw new MatchingDenied('write closed');return {outcome:'confirmed',policy:await tx.activateV2Weights(payload)};}
    const simulation=await service.simulateWeights(bearer,{object_id:id,weights});
    return {...simulation,expected_policy:policy.revision,global_effect:true,...confirmation,write_enabled:writeEnabled&&!!tx.activateV2Weights};
   }
   if(action==='preview_correction')return previewV2Correction(source,q,revision);
   if(action==='prepare_correction'||action==='commit_correction'){
    if(!fields('object_id,relation_id,profile_id,score,reason,expected_head')||!(q.expected_head===null||uuid(q.expected_head))||!tx.readV2Corrections)throw new MatchingStale('invalid correction command');
    const p=previewV2Correction(source,{object_id:id,relation_id:q.relation_id,profile_id:q.profile_id,score:q.score,reason:q.reason},revision);
    const key=correctionKey(p.relation_id,p.profile_id),head=heads.get(key);
    if(!allowed.has(key)||(head?.id??null)!==q.expected_head||p.coverage===null||head?.proposed_score===p.proposed_score&&head.source_revision===evidenceRevision)throw new MatchingStale('correction changed');
    const confirmation=await confirm('correction',{...p,expected_head:q.expected_head});
    if(!commit)return {...p,...confirmation,expected_head:q.expected_head,write_enabled:writeEnabled&&!!tx.appendV2Correction};
    if(!tx.appendV2Correction)throw new MatchingDenied('write closed');
    const record:V2Correction={id:tx.context.requestId,previous_id:head?.id??null,object_id:id,relation_id:p.relation_id,profile_id:p.profile_id,actor_id:tx.context.actorId,policy_revision:policy.revision,source_revision:evidenceRevision,original_score:p.original_score,proposed_score:p.proposed_score,coverage:p.coverage,qualification:p.qualification,reason:p.reason,recorded_at:tx.context.asOf};
    return {outcome:'confirmed',correction:await tx.appendV2Correction(record,record.previous_id,allowed)};
   }
   if(action==='prepare_decisions'||action==='commit_decisions'){
    if(!fields('object_id,relation_ids,status,reason'))throw new MatchingStale('invalid decisions');
    const p=previewV2Decision(source,{object_id:id,relation_ids:q.relation_ids,status:q.status,reason:q.reason},revision);
    const confirmation=await confirm('decisions',p);
    if(commit){if(!tx.decideCandidates)throw new MatchingDenied('write closed');return tx.decideCandidates({objectId:id,relationIds:p.relation_ids,revision:baseRevision,status:p.status as 'interessant'|'afgewezen',reason:p.reason as string|null});}
    return {...p,...confirmation,write_enabled:writeEnabled&&!!tx.decideCandidates};
   }
   if(!fields(commit?'object_id,relation_id,profile_id,manual_override,shared_relations':'object_id,relation_id,profile_id')||!uuid(q.relation_id)||!(q.profile_id===null||uuid(q.profile_id))||(commit&&(typeof q.manual_override!=='boolean'||!Array.isArray(q.shared_relations)||q.shared_relations.length>200||!q.shared_relations.every(uuid)||new Set(q.shared_relations).size!==q.shared_relations.length)))throw new MatchingStale('invalid link');
   const relation=q.relation_id,profile=q.profile_id as string|null;
   const a=beoordeelHandmatigGeselecteerdeRelatie(source.input,source.criteria,relation);
   const m=a.beoordeling,r=m?.financieleRoutes.find(r=>r.route.zoekprofielId===profile);
   if(!m||!r||a.reedsGekoppeld||a.besluit==='afgewezen'||source.input.excludedSellerRelations?.has(relation))throw new MatchingStale('candidate changed');
   const h=maakKandidaatConcept(source.input.object,m,r.route.key,{handmatigeAfwijking:true});
   const shared=[...new Set(vindDubbelePersoonSelecties([relation],source.activeLinked,maakEenduidigePersoonIndex(source.contacts)).flat().filter(i=>i!==relation))].sort();
   const needsOverride=r.route.kwalificatie==='afwijkend';
   if(!h.ok||shared.length>200||shared.some(i=>!source.names.has(i))||(commit&&(q.manual_override!==needsOverride||!eq([...(q.shared_relations as string[])].sort(),shared))))throw new MatchingStale('link review changed');
   const payload={objectId:id,relationId:relation,profileId:profile,revision:baseRevision,sharedRelations:shared};
   const confirmation=await confirm('link',{...payload,manual_override:needsOverride});
   if(commit){if(!tx.linkCandidate)throw new MatchingDenied('write closed');return tx.linkCandidate(payload);}
   return {object_id:id,relation_id:relation,profile_id:profile,revision,qualification:r.route.kwalificatie,manual_override_required:needsOverride,shared_relations:shared.map(i=>({id:i,name:source.names.get(i)!})),...confirmation,write_enabled:writeEnabled&&!!tx.linkCandidate,read_only:true,controls:h.concept.controles};
  });
 };
}
