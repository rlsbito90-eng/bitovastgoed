// V85.8A: read-only bridge to the existing authorized R2 source ports.
// No new SQL, no production route, no client-provided facts or default policy.
import {MatchingDenied,MatchingStale,type MatchingPorts} from './matchingReadService';
import {beoordeelHandmatigGeselecteerdeRelatie,berekenObjectKandidaatReadModel} from './objectCandidateReadModel';
import {projectExistingCriteria} from './matchingExistingFields';
import {projectFinancialSource,type FinancialContext} from './matchingFinancialSource';
import {projectSupplementalSource,type SupplementalContext} from './matchingSupplementalSource';
import {projectExtendedExistingFields,type ExistingExtension} from './matchingExtendedSource';
import {buildMatchingDetail} from './matchingDetailViewModel';
import {previewMatching,type Policy,type Strategy} from './matchingPolicy';
import type {AssessmentRecord} from './matchingHistory';
import type {Criterion} from './matchingCriteriaCatalog';
import type {EditState,Route} from './matchingEditService';
import {overlayMatchingHistory} from './matchingHistoryOverlay';
import {uuid,sourceRevision} from './matchingSourceAdapter';
type Scope=Parameters<typeof previewMatching>[0]['scope'];
type ProjectionOptions=Parameters<typeof projectExistingCriteria>[2];
export type Context={scope:Scope;actorId:string;revision:string;policy:Policy;strategy:Strategy|null;
 rules:ProjectionOptions['rules'];facts:ProjectionOptions['facts'];recordedInput?:boolean;history:readonly AssessmentRecord[];existingExtension?:ExistingExtension;financial?:FinancialContext;supplemental?:SupplementalContext;
 editAccess?:{headId:string|null;editRevision:string;canWrite:boolean;editableBuyerCriteria:readonly Criterion[]}};
export interface MatchingCRMContextPort {
 // Implemented by trusted server only. Must authenticate same bearer and
 // bind explicit confirmations, policy and exact route to source revision.
 read(bearer:string,scope:Scope):Promise<Context|null>;
}
type Query={objectId:string;relationId:string;profileId:string|null;mode:'manual'|'suggestion'};
const same=(a:Scope,b:Scope)=>a.objectId===b.objectId&&a.relationId===b.relationId&&a.profileId===b.profileId&&a.sourceRevision===b.sourceRevision;
export class MatchingCRMReadBridge {
 constructor(private readonly ports:MatchingPorts,private readonly context?:MatchingCRMContextPort){}
 private async resolve(bearer:string,raw:unknown){
  if(typeof bearer!=='string'||!bearer.trim()||bearer.length>8192)throw new MatchingDenied('access denied');
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).sort().join(',')!=='mode,objectId,profileId,relationId')throw new MatchingStale('invalid request');
  const q=raw as Query;
  if(!uuid(q.objectId)||!uuid(q.relationId)||(q.profileId!==null&&!uuid(q.profileId))||!['manual','suggestion'].includes(q.mode))throw new MatchingStale('invalid request');
  const initial=this.ports.readAuthorized?await this.ports.readAuthorized(bearer,q.objectId):null;
  const access=initial?initial.access:await this.ports.authorize(bearer,q.objectId);
  if(!access||!uuid(access.userId)||typeof access.scopeRevision!=='string'||!access.scopeRevision.trim())throw new MatchingDenied('access denied');
  const source=initial?initial.source:await this.ports.readComplete(bearer,access,q.objectId);
  if(!source.complete||source.input.object.id!==q.objectId||source.scopeRevision!==access.scopeRevision)throw new MatchingStale('incomplete source');
  const relation=source.input.relaties.find(r=>r.id===q.relationId&&!r.softDeletedAt);
  if(!relation)throw new MatchingDenied('access denied');
  const profile=q.profileId===null?null:source.input.zoekprofielen.find(p=>p.id===q.profileId&&p.relatieId===q.relationId&&p.status==='actief');
  if(q.profileId!==null&&!profile)throw new MatchingDenied('profile unavailable');
  const manual=beoordeelHandmatigGeselecteerdeRelatie(source.input,source.criteria,q.relationId);
  const candidate=q.mode==='manual'?manual.beoordeling:berekenObjectKandidaatReadModel(source.input,source.criteria).find(r=>r.relatieId===q.relationId);
  const route=candidate?.financieleRoutes.find(r=>r.route.zoekprofielId===q.profileId);
  if(!route)throw new MatchingStale('route unavailable');
  const scope={objectId:q.objectId,relationId:q.relationId,profileId:q.profileId,sourceRevision:access.scopeRevision};
  const ctx=await this.context?.read(bearer,scope)??null;
  function verifyContext(c:Context|null){
   if(c&&(!same(c.scope,scope)||c.actorId!==access!.userId||typeof c.revision!=='string'||!c.revision.trim()))throw new MatchingStale('invalid context');
  }
  verifyContext(ctx);
  // Only fields actually present in the accepted R2 source projection.
  // Additional CRM columns, legal/finance facts and normalized geography
  // require a new authoritative projection, not guesses from free text.
  let detailScope:Scope=scope;
  let preview:ReturnType<typeof previewMatching>|null=null;
  let editState:EditState|null=null;
  let correctionReviewRequired=false;
  let unmapped:ReturnType<typeof projectExistingCriteria>['unmapped']=[];
  let financialDiagnostics:ReturnType<typeof projectFinancialSource>['financialDiagnostics']=[];
  let supplementalDiagnostics:Pick<ReturnType<typeof projectSupplementalSource>,'geography'|'transaction'>|null=null;
  if(ctx&&profile){
   const o=source.input.object;
   const objectRow={id:o.id,property_type_id:o.propertyTypeId,vraagprijs:o.vraagprijs,soft_deleted_at:o.softDeletedAt,is_archived:o.isArchived,leegstand_pct:o.leegstandPct??null};
   const profileRow={id:profile.id,relatie_id:profile.relatieId,status:profile.status,property_type_ids:profile.propertyTypeIds,prijs_min:profile.prijsMin,prijs_max:profile.prijsMax,steden:profile.steden,regio:profile.regio};
   const options={objectId:q.objectId,relationId:q.relationId,profileId:profile.id,rules:ctx.rules,facts:ctx.facts,recordedInput:ctx.recordedInput};
   const projected=ctx.existingExtension?projectExtendedExistingFields(objectRow,profileRow,options,ctx.existingExtension):projectExistingCriteria(objectRow,profileRow,options);
   const financial=ctx.financial?projectFinancialSource(scope,o,source.criteria.get(q.relationId)??[],ctx.financial):null;
   unmapped=[...projected.unmapped,...(financial?.unmapped??[])];
   financialDiagnostics=financial?.financialDiagnostics??[];
   const asOf=new Date(this.ports.now()).toISOString();
   const supplemental=ctx.supplemental?projectSupplementalSource(scope,ctx.supplemental,asOf):null;
   if(supplemental)supplementalDiagnostics={geography:supplemental.geography,transaction:supplemental.transaction};
   const baseline:Parameters<typeof previewMatching>[0]={scope,policy:ctx.policy,strategy:ctx.strategy,rules:[...projected.rules,...(financial?.rules??[]),...(supplemental?.rules??[])],facts:[...projected.facts,...(financial?.facts??[]),...(supplemental?.facts??[])],exceptions:[],protectedCriteria:supplemental?.protectedCriteria,asOf};
   // R2 authorization revision covers the entire visible CRM snapshot and
   // actor. A V85 correction instead binds only this route's actual scoring
   // inputs. A contact rename or an unrelated investor must not invalidate it.
   baseline.rules=[...baseline.rules].sort((a,b)=>a.id.localeCompare(b.id));
   baseline.facts=[...baseline.facts].sort((a,b)=>a.id.localeCompare(b.id));
   if(baseline.protectedCriteria)baseline.protectedCriteria=[...baseline.protectedCriteria].sort();
   const digest=await sourceRevision(JSON.parse(JSON.stringify({
    objectId:q.objectId,relationId:q.relationId,profileId:q.profileId,strategy:baseline.strategy,
    rules:baseline.rules,facts:baseline.facts,protectedCriteria:baseline.protectedCriteria??[]
   })));
   detailScope={...scope,sourceRevision:digest};
   baseline.scope=detailScope;
   const overlaid=overlayMatchingHistory(baseline,ctx.history,ctx.editAccess?.headId);
   correctionReviewRequired=overlaid.requiresReview;
   preview=previewMatching(overlaid.input);
   const grant=ctx.editAccess;
   if(grant){
    if(typeof grant.editRevision!=='string'||!grant.editRevision.trim()||typeof grant.canWrite!=='boolean'||!Array.isArray(grant.editableBuyerCriteria))throw new MatchingStale('invalid edit access');
    editState={snapshot:{input:overlaid.input,editRevision:grant.editRevision,editableBuyerCriteria:grant.editableBuyerCriteria},
     profileName:profile.naam?.trim()||'Zoekprofiel zonder naam',legacy:{fit:route.kwaliteit?.aansluiting??null,priority:route.prioriteit,assessed:route.kwaliteit?.beoordeeld??null,total:route.kwaliteit?.totaal??null},
     history:ctx.history,headId:grant.headId,canWrite:grant.canWrite&&!correctionReviewRequired};
   }
  }
  const detail=buildMatchingDetail({scope:detailScope,profileName:profile?profile.naam?.trim()||'Zoekprofiel zonder naam':null,mode:q.mode,
   legacy:{fit:route.kwaliteit?.aansluiting??null,priority:route.prioriteit,assessed:route.kwaliteit?.beoordeeld??null,total:route.kwaliteit?.totaal??null},
   preview,history:ctx?.history??[]});
  // Recheck the supplemental revision and canonical source before returning.
  const afterContext=await this.context?.read(bearer,scope)??null;
  verifyContext(afterContext);
  if((ctx?.revision??null)!==(afterContext?.revision??null))throw new MatchingStale('context changed');
  const after=await this.ports.authorize(bearer,q.objectId);
  if(!after||after.userId!==access.userId||after.scopeRevision!==access.scopeRevision)throw new MatchingStale('source changed');
  const response={detail,alreadyLinked:manual.reedsGekoppeld,decision:manual.besluit,readOnly:true as const,correctionReviewRequired,
   extendedStatus:!ctx?'policy_or_evidence_unavailable':!profile?'general_route_not_mapped':ctx.supplemental?'partial_with_supplemental_fields':ctx.financial?'partial_with_financial_fields':ctx.existingExtension?'extended_existing_fields_only':'partial_existing_fields_only',
   unmapped,financialDiagnostics,supplementalDiagnostics,canWrite:false as const};
  return {response,editState,actorId:access.userId};
 }
 async read(bearer:string,raw:unknown){return (await this.resolve(bearer,raw)).response;}
 // Server-only state. Use transaction-bound source/context ports for writes;
 // never expose this method directly as an HTTP response or authorize a write from a read result.
 async loadEditState(bearer:string,route:Route,actorId:string):Promise<EditState>{
  const r=await this.resolve(bearer,{objectId:route.objectId,relationId:route.relationId,profileId:route.profileId,mode:'manual'});
  if(r.actorId!==actorId||!r.editState)throw new MatchingDenied('edit state unavailable');
  return r.editState;
 }
}
