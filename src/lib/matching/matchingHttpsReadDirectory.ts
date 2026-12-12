// HTTPS matching transport. Server only, fixed project and caller's verified JWT.
// No postgres login, pg pool, service key, or caller-supplied identity.
import {decodeMatchingSource,sourceRevision,uuid} from './matchingSourceAdapter';
import type {VerifiedSession} from './matchingRuntimeDatabase';
import {MatchingReadService,MatchingDenied,MatchingStale,type MatchingPorts} from './matchingReadService';
import type {MatchingSnapshotTicket} from './matchingSnapshotTicket';
import {beoordeelHandmatigGeselecteerdeRelatie} from './objectCandidateReadModel';
import {maakKandidaatConcept} from './rolMandaatAdapter';
import {maakEenduidigePersoonIndex,vindDubbelePersoonSelecties} from '@/lib/relaties/ondernemingsKoppelingen';
import {bepaalObjectAanbiederRelaties} from './objectAanbiederUitsluiting';
import {previewV2Decision,previewV2Correction} from './matchingV2WorkflowPreview';
import {decodeExtendedMatchingSource,compareRecordedSupplemental} from './matchingExtendedHttpsSource';
export const crmApiBase='https://vyjocdlwfxrblusfngfq.supabase.co';
const issuer=crmApiBase+'/auth/v1';
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function claims(token:string):VerifiedSession|null{
 if(token.length>8192||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))return null;
 try{
  const c:unknown=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'));
  if(!obj(c)||c.iss!==issuer||c.aud!=='authenticated'||c.role!=='authenticated'||c.is_anonymous!==false||
     !uuid(c.sub)||!uuid(c.session_id)||typeof c.exp!=='number'||!Number.isSafeInteger(c.exp)||
     c.exp*1000<=Date.now()||(c.aal!=='aal1'&&c.aal!=='aal2'))return null;
  return {actorId:c.sub,sessionId:c.session_id,expiresAt:c.exp*1000,aal:c.aal};
 }catch{return null;}
}

async function boundedJSON(r:Response,limit:number):Promise<unknown>{
 if(!r.ok||!r.body)throw new MatchingStale('source unavailable');
 const reader=r.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new MatchingStale('response too large');}chunks.push(value);}}
 finally{reader.releaseLock();}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
}
export function createHttpsMatchingDirectory(config:{publishableKey:string;ticket:MatchingSnapshotTicket;fetcher?:typeof fetch;sourceVersion?:'v1'|'v2'}){
 if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey))throw Error('publishable key required');
 const fetcher=config.fetcher??fetch;
 const sourceVersion=config.sourceVersion??'v1';
 if(!['v1','v2'].includes(sourceVersion))throw Error('invalid source version');
 async function user(token:string,c:VerifiedSession){
  const r=await fetcher(issuer+'/user',{method:'GET',headers:{apikey:config.publishableKey,Authorization:'Bearer '+token,Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!r.ok)throw new MatchingDenied('access denied');
  const data=await boundedJSON(r,262144);
  if(!obj(data)||data.id!==c.actorId||data.is_anonymous!==false||c.expiresAt<=Date.now())throw new MatchingDenied('access denied');
 }
 return async(bearer:string,raw:unknown)=>{
  if(!obj(raw)||Object.keys(raw).sort().join(',')!=='action,query'||!obj(raw.query))throw new MatchingStale('invalid request');
  const action=raw.action,q=raw.query;
  if(!['read','assess','selection','prepare_link','simulate_weights','prepare_decisions','preview_correction'].includes(String(action)))throw new MatchingDenied('read-only pilot');
  if(!uuid(q.object_id))throw new MatchingStale('invalid scope');
  const id=q.object_id;
  const c=claims(bearer);if(!c)throw new MatchingDenied('access denied');
  await user(bearer,c);
  let firstRevision:string|null=null;
  let extended:ReturnType<typeof decodeExtendedMatchingSource>|null=null;
  const fresh=async(token:string,objectId:string)=>{
   if(token!==bearer||objectId!==id||c.expiresAt<=Date.now())throw new MatchingDenied('access denied');
   const r=await fetcher(crmApiBase+'/rest/v1/rpc/bito_matching_https_source_'+sourceVersion,{method:'POST',headers:{apikey:config.publishableKey,Authorization:'Bearer '+bearer,'Content-Type':'application/json',Accept:'application/json','Content-Profile':'public','Accept-Profile':'public'},body:JSON.stringify({p_object_id:id}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
   if(r.status===401||r.status===403)throw new MatchingDenied('access denied');
   const rawSource=await boundedJSON(r,9*1024*1024);
   extended=sourceVersion==='v2'?decodeExtendedMatchingSource(rawSource,id):null;
   const source=extended?extended.source:decodeMatchingSource(rawSource,id);
   // This branch is build-gated to isolated previews; original source remains intact.
   source.input={...source.input,weightedReview:true,...(extended?{supplementalReview:new Map([...extended.profiles].map(([id,profile])=>[id,compareRecordedSupplemental(extended!.object,profile)]))}:{}),excludedSellerRelations:bepaalObjectAanbiederRelaties(source.input.object,source.input.relaties,source.contacts)};
   if(source.actor!==c.actorId)throw new MatchingDenied('actor changed');
   const revision=await sourceRevision(rawSource);
   if(firstRevision!==null&&firstRevision!==revision)throw new MatchingStale('source changed');
   firstRevision=revision;
   return {access:{userId:c.actorId,scopeRevision:revision},source:{...source,scopeRevision:revision}};
  };
  // Each RPC is its own RLS-filtered statement snapshot. Do not represent
  // separate HTTPS requests as a single serializable database transaction.
  const ports:MatchingPorts={readAuthorized:fresh,authorize:async(t,i)=>(await fresh(t,i)).access,
    readComplete:async(t,a,i)=>{const s=await fresh(t,i);if(s.access.userId!==a.userId||s.access.scopeRevision!==a.scopeRevision)throw new MatchingStale('source changed');return s.source;},
    newId:()=>crypto.randomUUID(),now:()=>Date.now()};
  const service=new MatchingReadService(ports,config.ticket);
  let result:unknown;
  if(action==='simulate_weights'){if(sourceVersion!=='v2')throw new MatchingDenied('simulation unavailable');result=await service.simulateWeights(bearer,q);}
  else if(action==='read')result=await service.read(bearer,q);
  else if(action==='assess')result=await service.assess(bearer,q);
  else if(action==='selection')result=await service.prepareSelection(bearer,q);
  else if(action==='prepare_decisions'||action==='preview_correction'){
   if(sourceVersion!=='v2')throw new MatchingDenied('workflow unavailable');
   const {source,access}=await fresh(bearer,id);
   result=action==='prepare_decisions'?previewV2Decision(source,q,access.scopeRevision):previewV2Correction(source,q,access.scopeRevision);
   await fresh(bearer,id);
  }
  else{
   if(Object.keys(q).sort().join(',')!=='object_id,profile_id,relation_id'||!uuid(q.relation_id)||!(q.profile_id===null||uuid(q.profile_id)))throw new MatchingStale('invalid link selection');
   const {source,access}=await fresh(bearer,id);
   const assessment=beoordeelHandmatigGeselecteerdeRelatie(source.input,source.criteria,q.relation_id);
   const match=assessment.beoordeling;
   const route=match?.financieleRoutes.find(v=>v.route.zoekprofielId===q.profile_id);
   if(!match||!route||assessment.reedsGekoppeld||assessment.besluit==='afgewezen')throw new MatchingStale('candidate requires review');
   const handoff=maakKandidaatConcept(source.input.object,match,route.route.key,{handmatigeAfwijking:true});
   if(!handoff.ok)throw new MatchingStale('candidate requires review');
   const shared=[...new Set(vindDubbelePersoonSelecties([q.relation_id],source.activeLinked,maakEenduidigePersoonIndex(source.contacts)).flat().filter(i=>i!==q.relation_id))].sort();
   if(shared.length>200||shared.some(i=>!source.names.has(i)))throw new MatchingStale('shared identity requires review');
   result={object_id:id,relation_id:q.relation_id,profile_id:q.profile_id,revision:access.scopeRevision,qualification:route.route.kwalificatie,controls:handoff.concept.controles,manual_override_required:route.route.kwalificatie==='afwijkend',shared_relations:shared.map(i=>({id:i,name:source.names.get(i)!})),write_enabled:false,read_only:true};
   await fresh(bearer,id);
  }
  // Existing read/assess/selection service re-reads authorized source before
  // returning; prepare_link explicitly does likewise. Final Auth verification
  // never grants a right absent from the source RPC.
  await user(bearer,c);
  if(sourceVersion==='v2'&&(action==='read'||action==='assess')){
   const snapshot=extended as ReturnType<typeof decodeExtendedMatchingSource>|null;
   if(!snapshot||!obj(result))throw new MatchingStale('extended source unavailable');
   const key=action==='read'?'rows':'routes';
   const entries=result[key];if(!Array.isArray(entries))throw new MatchingStale('invalid directory');
   const response={...result,source_version:'v2', [key]:entries.map(row=>{
    if(!obj(row))throw new MatchingStale('invalid directory row');
    const p=row.profile_id===null?undefined:snapshot.profiles.get(String(row.profile_id));
    const relationId=action==='read'?row.relation_id:result.relation_id;
    if(row.profile_id!==null&&(!p||p.relatie_id!==relationId))throw new MatchingStale('invalid extended scope');
    return {...row,supplemental_review:compareRecordedSupplemental(snapshot.object,p)};
   })};
   if(new TextEncoder().encode(JSON.stringify(response)).byteLength>1048576)throw new MatchingStale('extended response too large');
   return response;
  }
  return result;
 };
}
