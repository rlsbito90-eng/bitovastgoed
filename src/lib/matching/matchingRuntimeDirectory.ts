// V91B: shared server read and link service. All reads and the optional link
// run on one verified, authenticated SERIALIZABLE CRM transaction per request.
import type {AuthorizedMatchingDatabase} from './matchingCRMEditPort';
import {decodeMatchingSource,sourceRevision,uuid} from './matchingSourceAdapter';
import {MatchingReadService,MatchingDenied,MatchingStale,type MatchingPorts} from './matchingReadService';
import type {MatchingSnapshotTicket} from './matchingSnapshotTicket';
import {berekenObjectKandidaatReadModel,beoordeelHandmatigGeselecteerdeRelatie} from './objectCandidateReadModel';
import {maakKandidaatConcept} from './rolMandaatAdapter';
import {r2RankingSettings} from './matchingR2RankingSettings';
import {rankingSettingsView,rankingPreview,confirmRankingPreview} from './matchingRankingAdmin';
import {maakEenduidigePersoonIndex,vindDubbelePersoonSelecties} from '@/lib/relaties/ondernemingsKoppelingen';
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:unknown,keys:string[])=>object(v)&&Object.keys(v).sort().join(',')===[...keys].sort().join(',');
type Route={object_id:string;relation_id:string;profile_id:string|null};
type Commit=Route&{revision:string;shared_relations:string[];manual_override:boolean};
const routeOK=(v:Record<string,unknown>)=>uuid(v.object_id)&&uuid(v.relation_id)&&(v.profile_id===null||uuid(v.profile_id));
export function createMatchingRuntimeDirectory(db:AuthorizedMatchingDatabase,ticket:MatchingSnapshotTicket,linkEnabled:boolean,decisionEnabled=false,weightedRankingEnabled=false,rankingAdminEnabled=false){
 return async(bearer:string,raw:unknown)=>{
  if(!object(raw)||!exact(raw,['action','query'])||!object(raw.query))throw new MatchingStale('invalid request');
  const action=raw.action,q=raw.query;
  if(!['read','assess','selection','prepare_link','link','prepare_decisions','decide','ranking_settings','ranking_preview','ranking_activate'].includes(String(action)))throw new MatchingStale('invalid request');
  if((action==='link'&&!linkEnabled)||(action==='decide'&&!decisionEnabled))throw new MatchingDenied('write disabled');
  const adminAction=['ranking_settings','ranking_preview','ranking_activate'].includes(String(action));
  if(adminAction&&(!weightedRankingEnabled||!rankingAdminEnabled))throw new MatchingDenied('ranking administration disabled');
  return db.transaction(bearer,action==='link'||action==='decide'||action==='ranking_activate'?'write':'read',async tx=>{
   if(tx.role!=='authenticated'||tx.isolation!=='serializable'||!uuid(tx.context.actorId))throw new MatchingDenied('access denied');
   const fresh=async(token:string,id:string)=>{
    if(token!==bearer||!uuid(id))throw new MatchingDenied('access denied');
    const rows=await tx.querySource('SELECT public.bito_matching_source_v1($1::uuid) AS source',[id]);
    if(rows.length!==1)throw new MatchingStale('source unavailable');
    const source=decodeMatchingSource(rows[0].source,id);
    if(source.actor!==tx.context.actorId)throw new MatchingDenied('access denied');
    const rawRevision=await sourceRevision(rows[0].source);
    // Only the existing approved general policy is used; do not infer an
    // investment strategy from an asset type or a free-text CRM field.
    let revision=rawRevision;
    if(weightedRankingEnabled){
     if(!tx.readRankingPolicy)throw new MatchingStale('ranking policy unavailable');
     const policy=await tx.readRankingPolicy();
     const rankingSettings=r2RankingSettings(policy,null);
     source.input.rankingSettings=rankingSettings;
     revision=await sourceRevision({source:rawRevision,rankingPolicy:policy});
    }
    return {rawRevision,access:{userId:source.actor,scopeRevision:revision},source:{...source,scopeRevision:revision}};
   };
   const ports:MatchingPorts={readAuthorized:fresh,authorize:async(t,id)=>(await fresh(t,id)).access,
    readComplete:async(t,a,id)=>{const s=await fresh(t,id);if(s.access.userId!==a.userId||s.access.scopeRevision!==a.scopeRevision)throw new MatchingStale('source changed');return s.source;},
    newId:()=>tx.context.requestId,now:()=>Date.now()};
   const service=new MatchingReadService(ports,ticket);
   if(action==='read')return service.read(bearer,q);
   if(action==='assess')return service.assess(bearer,q);
   if(action==='selection')return service.prepareSelection(bearer,q);
   if(adminAction){
    const fields=action==='ranking_settings'?['object_id']:action==='ranking_preview'?['object_id','weights']:['object_id','weights','ticket','acknowledge_global_effect'];
    if(!exact(q,fields)||!uuid(q.object_id))throw new MatchingStale('invalid ranking request');
    const {source,rawRevision}=await fresh(bearer,q.object_id);
    if(!tx.rankingAdminAllowed||!await tx.rankingAdminAllowed()||!tx.readRankingPolicy)throw new MatchingDenied('ranking administration denied');
    const policy=await tx.readRankingPolicy(),writeEnabled=!!tx.activateRankingPolicy;
    if(action==='ranking_settings')return rankingSettingsView(policy,writeEnabled);
    const input={actorId:tx.context.actorId,objectId:q.object_id,rawRevision,policy,input:source.input,criteria:source.criteria,names:source.names};
    if(action==='ranking_preview')return rankingPreview(input,q.weights,ticket,Date.now());
    if(q.acknowledge_global_effect!==true||typeof q.ticket!=='string'||!tx.activateRankingPolicy)throw new MatchingDenied('explicit confirmation required');
    const next=await confirmRankingPreview(input,q.weights,q.ticket,ticket,Date.now());
    const saved=await tx.activateRankingPolicy(policy.revision,next);
    return {outcome:'confirmed',previous_policy_revision:policy.revision,settings:rankingSettingsView(saved,true),all_existing_exceptions_require_review:true};
   }
   if(action==='prepare_decisions'||action==='decide'){
    const fields=['object_id','relation_ids','status','reason'];
    if(!exact(q,action==='decide'?[...fields,'revision']:fields)||!uuid(q.object_id)||!Array.isArray(q.relation_ids)||q.relation_ids.length<1||q.relation_ids.length>25||!q.relation_ids.every(uuid)||new Set(q.relation_ids).size!==q.relation_ids.length||
     !(q.status==='interessant'&&q.reason===null||q.status==='afgewezen'&&typeof q.reason==='string'&&['type','locatie','budget','rendement','strategie','huursituatie','staat','overig'].includes(q.reason)))throw new MatchingStale('invalid decisions');
    const ids=q.relation_ids as string[];
    const {source,access,rawRevision}=await fresh(bearer,q.object_id);
    const eligible=new Set(berekenObjectKandidaatReadModel(source.input,source.criteria).map(r=>r.relatieId));
    if(ids.some(id=>!eligible.has(id)||source.input.reedsGekoppeld.has(id)||!source.names.has(id)||source.input.besluiten[id]?.status==='afgewezen'))throw new MatchingStale('selection changed');
    if(action==='prepare_decisions')return {object_id:q.object_id,relation_ids:ids,status:q.status,reason:q.reason,revision:access.scopeRevision,write_enabled:decisionEnabled,read_only:true,companies:ids.map(id=>({id,name:source.names.get(id)!}))};
    if(q.revision!==access.scopeRevision)throw new MatchingStale('selection changed');
    if(!tx.decideCandidates)throw new MatchingDenied('decision unavailable');
    return tx.decideCandidates({objectId:q.object_id,relationIds:ids,revision:rawRevision,status:q.status as 'interessant'|'afgewezen',reason:q.reason as string|null});
   }
   if(!routeOK(q)||!exact(q,action==='link'?['object_id','relation_id','profile_id','revision','shared_relations','manual_override']:['object_id','relation_id','profile_id']))throw new MatchingStale('invalid link selection');
   const r=q as unknown as Route;
   const {source,access,rawRevision}=await fresh(bearer,r.object_id);
   const assessment=beoordeelHandmatigGeselecteerdeRelatie(source.input,source.criteria,r.relation_id);
   const match=assessment.beoordeling;
   const route=match?.financieleRoutes.find(v=>v.route.zoekprofielId===r.profile_id);
   if(!match||!route||assessment.reedsGekoppeld||assessment.besluit==='afgewezen')throw new MatchingStale('candidate requires review');
   const handoff=maakKandidaatConcept(source.input.object,match,route.route.key,{handmatigeAfwijking:true});
   if(!handoff.ok)throw new MatchingStale('candidate requires review');
   const shared=[...new Set(vindDubbelePersoonSelecties([r.relation_id],source.activeLinked,maakEenduidigePersoonIndex(source.contacts)).flat().filter(id=>id!==r.relation_id))].sort();
   if(shared.length>200||shared.some(id=>!source.names.has(id)))throw new MatchingStale('shared identity requires review');
   const needsOverride=route.route.kwalificatie==='afwijkend';
   if(action==='prepare_link')return {object_id:r.object_id,relation_id:r.relation_id,profile_id:r.profile_id,revision:access.scopeRevision,
    qualification:route.route.kwalificatie,controls:handoff.concept.controles,manual_override_required:needsOverride,
    shared_relations:shared.map(id=>({id,name:source.names.get(id)!})),write_enabled:linkEnabled,read_only:true};
   const command=q as unknown as Commit;
   if(command.revision!==access.scopeRevision||typeof command.manual_override!=='boolean'||command.manual_override!==needsOverride||
    !Array.isArray(command.shared_relations)||command.shared_relations.length>200||!command.shared_relations.every(uuid)||
    JSON.stringify([...command.shared_relations].sort())!==JSON.stringify(shared))throw new MatchingStale('selection changed');
   if(!tx.linkCandidate)throw new MatchingDenied('link unavailable');
   return tx.linkCandidate({objectId:r.object_id,relationId:r.relation_id,profileId:r.profile_id,revision:rawRevision,sharedRelations:shared});
  });
 };
}
