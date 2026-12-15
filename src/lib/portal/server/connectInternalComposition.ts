import {maakRoleDraftReviewPort,maakRoleDraftProductionCandidatePort,type RoleDraftReviewPorts} from './brokerageRoleDraftReviewPort';
import {maakBrokerageReviewPort,maakBrokerageProductionCandidatePort} from './brokerageRegisterReviewPort';
import {maakInternalRegistrationProofReview,assertSyntheticProofReviewOrigin,assertProductionProofTarget,maakInternalRegistrationProofProduction,type RegistrationProofMode} from './pilotRegistrationProofReview';
import {maakFreshInternalAdminPorts,maakFreshWorkspacePort,maakFreshFollowupPort,type FreshAdminDb} from './freshAdminPorts';
import {maakFreshInternalHistoryPorts} from './freshHistoryPorts';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakTypedRuntimePort} from './typedRuntimePort';
import {TYPED_RUNTIME_PRODUCTION_APPROVED,PILOT_DOCUMENT_REVIEW_APPROVED} from '../../../../portal-server/production-typed-runtime-queries.mjs';
import {maakContactControlHttp} from './contactControlHttp';
import {maakSellerAdminTransportReview,SELLER_ADMIN_REVIEW_SQL} from './sellerAdminTransportReview';
import {maakAccountInboxService} from './accountInboxService';
import {maakCrmLiveSessionCheck,maakSupabaseIdentityVerifier} from './identityVerifier';
import {maakApplicantLookup} from './applicantDirectory';
import {maakOperatorProfileReviewPort,maakOperatorProfileProductionCandidatePort,type OperatorReviewPorts} from './legalDraftBundleOperatorReviewPort';

export const INTERNAL_HTTP_PORTS=['account','legal','mandate','publication','history','followup','internalBudget'] as const;
export type InternalHttpDbs=Record<typeof INTERNAL_HTTP_PORTS[number],FreshAdminDb>;
export const INTERNAL_BUDGET_SQL='select bito_portal_private.consume_internal_request_budget($1::text) as allowed';
const paths=new Set(['accounts','onboarding-review','publicatie','voorwaardenhistorie','interesse','mandaatlink','templates','documenten','relatieakkoorden','relatieakkoord-pdf','document-pdf','objectvoorwaarden','platform-activering','contacttoegang'].map(p=>'/api/internal/connect/'+p));
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const reject=(status:number)=>new Response(JSON.stringify({ok:false}),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
const isOrigin=(s:string)=>{try{return new URL(s).origin===s&&new URL(s).protocol==='https:';}catch{return false;}};
const ref=/^[a-z0-9]{20}$/;
export function assertInternalHttpPorts(dbs:InternalHttpDbs){
 if(!dbs||Object.keys(dbs).length!==INTERNAL_HTTP_PORTS.length||INTERNAL_HTTP_PORTS.some(k=>!Object.prototype.hasOwnProperty.call(dbs,k)||typeof dbs[k]?.query!=='function')||new Set(INTERNAL_HTTP_PORTS.map(k=>dbs[k])).size!==INTERNAL_HTTP_PORTS.length)throw Error('Missing or shared internal HTTP database port');
}
type Config={enabled:boolean;crmOrigin:string;sellerOrigin:string;crmProjectRef:string;externalProjectRef:string;crmPublishableKey:string};
export type BrokerageInternalPorts={readDb:FreshAdminDb;writeDb?:FreshAdminDb};
type Deps={sellerWorkspace?:{db:Parameters<typeof maakSellerAdminTransportReview>[0]['db']};typedRuntimeProduction?:boolean;typedRuntimeReview?:boolean;operatorProduction?:boolean;operatorReview?:OperatorReviewPorts;roleDraftProduction?:()=>RoleDraftReviewPorts;roleDraftReview?:RoleDraftReviewPorts;createDbs:()=>InternalHttpDbs;lookupApplicant:(subject:string)=>Promise<unknown>;trustedClientKey:(r:Request)=>Promise<string|null>;brokerageReview?:BrokerageInternalPorts&{writeDb:FreshAdminDb};brokerageProduction?:()=>BrokerageInternalPorts};
/** Internal composition only. No route registration, credentials or production
 * approval are provided by this module. The separate budget facade must be
 * installed and reviewed before a host can use this composition. */
export function maakCompleteFreshInternalComposition(config:Config,deps:Deps,reviewRegistrationProofs?:RegistrationProofMode){
 if(typeof window!=='undefined')throw Error('Server only');
 if(config.enabled!==true)return async(_r:Request)=>reject(503);
 const {crmOrigin,sellerOrigin,crmProjectRef,externalProjectRef,crmPublishableKey}=config;
 if(deps.typedRuntimeProduction&&(!TYPED_RUNTIME_PRODUCTION_APPROVED||deps.typedRuntimeReview||deps.operatorProduction||deps.roleDraftProduction||deps.brokerageProduction||reviewRegistrationProofs!=='production-candidate'))throw Error('Typed runtime production is closed');
 if(deps.typedRuntimeReview){if(reviewRegistrationProofs==='production-candidate')throw Error('Typed fixture cannot use production target');assertSyntheticProofReviewOrigin(crmOrigin);assertSyntheticProofReviewOrigin(sellerOrigin);}
 if(deps.operatorProduction){if(deps.operatorReview||deps.roleDraftProduction||deps.roleDraftReview||deps.brokerageProduction||deps.brokerageReview||reviewRegistrationProofs!=='production-candidate')throw Error('Invalid production profile composition');assertProductionProofTarget({crmOrigin,portalOrigin:sellerOrigin,crmProjectRef,externalProjectRef});}
 if(deps.operatorReview){if(deps.roleDraftProduction||deps.brokerageProduction||reviewRegistrationProofs==='production-candidate')throw Error('Operator profile review not available in production');assertSyntheticProofReviewOrigin(crmOrigin);assertSyntheticProofReviewOrigin(sellerOrigin);}
 if(deps.roleDraftProduction){if(deps.roleDraftReview||deps.brokerageReview||deps.brokerageProduction||reviewRegistrationProofs!=='production-candidate')throw Error('Invalid production role composition');assertProductionProofTarget({crmOrigin,portalOrigin:sellerOrigin,crmProjectRef,externalProjectRef});}
 if(deps.roleDraftReview){if(deps.brokerageProduction||reviewRegistrationProofs==='production-candidate')throw Error('Role draft review not available in production');assertSyntheticProofReviewOrigin(crmOrigin);assertSyntheticProofReviewOrigin(sellerOrigin);}
 if(deps.brokerageProduction){if(deps.brokerageReview||reviewRegistrationProofs!=='production-candidate')throw Error('Invalid production brokerage composition');assertProductionProofTarget({crmOrigin,portalOrigin:sellerOrigin,crmProjectRef,externalProjectRef});}
 if(deps.brokerageReview){assertSyntheticProofReviewOrigin(crmOrigin);assertSyntheticProofReviewOrigin(sellerOrigin);}
 if(reviewRegistrationProofs===true){assertSyntheticProofReviewOrigin(crmOrigin);assertSyntheticProofReviewOrigin(sellerOrigin);}
 if(reviewRegistrationProofs==='production-candidate')assertProductionProofTarget({crmOrigin,portalOrigin:sellerOrigin,crmProjectRef,externalProjectRef});
 if(!isOrigin(crmOrigin)||!isOrigin(sellerOrigin)||crmOrigin===sellerOrigin||!ref.test(crmProjectRef)||!ref.test(externalProjectRef)||crmProjectRef===externalProjectRef||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(crmPublishableKey)||typeof deps.createDbs!=='function'||typeof deps.lookupApplicant!=='function'||typeof deps.trustedClientKey!=='function')throw Error('Invalid internal CRM configuration');
 const internalIssuer='https://'+crmProjectRef+'.supabase.co/auth/v1',externalIssuer='https://'+externalProjectRef+'.supabase.co/auth/v1';
 let handlers:{internal:ReturnType<typeof maakInternalPublicationHttp>;contact:ReturnType<typeof maakContactControlHttp>;seller?:ReturnType<typeof maakSellerAdminTransportReview>}|undefined;
 function build(){
  const dbs=deps.createDbs();assertInternalHttpPorts(dbs);
  const b=deps.brokerageReview??deps.brokerageProduction?.();
  if(b&&[b.readDb,b.writeDb].some(db=>db!==undefined&&Object.values(dbs).includes(db)))throw Error('Shared commercial register transport');
  const brokerageReview=b?(deps.brokerageProduction?maakBrokerageProductionCandidatePort({crmOrigin,portalOrigin:sellerOrigin,crmProjectRef,externalProjectRef,...b}):maakBrokerageReviewPort({reviewOrigin:crmOrigin,...deps.brokerageReview!})):undefined;
  const role=deps.roleDraftReview??deps.roleDraftProduction?.();
  if(role&&[role.readDb,role.writeDb].some(db=>db!==undefined&&[...Object.values(dbs),b?.readDb,b?.writeDb].includes(db)))throw Error('Shared role draft transport');
  const roleDraftReview=role?(deps.roleDraftProduction?maakRoleDraftProductionCandidatePort({crmOrigin,portalOrigin:sellerOrigin,crmProjectRef,externalProjectRef,...role}):maakRoleDraftReviewPort({origin:crmOrigin,...role})):undefined;
  const operator=deps.operatorReview;
  if(operator&&[operator.readDb,operator.writeDb].some(db=>db!==undefined&&[...Object.values(dbs),b?.readDb,b?.writeDb,role?.readDb,role?.writeDb].includes(db)))throw Error('Shared operator profile transport');
  const operatorReview=operator?maakOperatorProfileReviewPort({origin:crmOrigin,...operator}):deps.operatorProduction?maakOperatorProfileProductionCandidatePort({db:dbs.legal,crmOrigin,portalOrigin:sellerOrigin,crmProjectRef,externalProjectRef}):undefined;
  const verify=maakSupabaseIdentityVerifier({issuer:internalIssuer,publishableKey:crmPublishableKey,sessionActive:maakCrmLiveSessionCheck(dbs.account,internalIssuer),includeSession:!!deps.sellerWorkspace||!!roleDraftReview||!!operatorReview||!!deps.typedRuntimeProduction||!!deps.typedRuntimeReview});
  const lookup=maakApplicantLookup(externalIssuer,internalIssuer,deps.lookupApplicant);
  const admin=maakFreshInternalAdminPorts({externalIssuer,accountDb:dbs.account,legalDb:dbs.legal,mandateDb:dbs.mandate,lookup});
  const history=maakFreshInternalHistoryPorts({historyDb:dbs.history});
  const proofReview=reviewRegistrationProofs===true?maakInternalRegistrationProofReview({origin:crmOrigin,historyDb:dbs.history}):reviewRegistrationProofs==='production-candidate'?maakInternalRegistrationProofProduction({historyDb:dbs.history}):{};
  const allowRequest=async(r:Request)=>{
   try{
    const key=await deps.trustedClientKey(r);
    if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))return false;
    const {rows}=await dbs.internalBudget.query(INTERNAL_BUDGET_SQL,[key]);
    return rows.length===1&&!!rows[0]&&typeof rows[0]==='object'&&Object.keys(rows[0]).length===1&&'allowed' in rows[0]&&rows[0].allowed===true;
   }catch{return false;}
  };
  const shared={origin:crmOrigin,internalIssuer,externalIssuer,verify,allowRequest};
  const sellerDb=deps.sellerWorkspace?.db;
  if(deps.sellerWorkspace&&(!sellerDb||typeof sellerDb.query!=='function'||[...Object.values(dbs),b?.readDb,b?.writeDb,role?.readDb,role?.writeDb,operator?.readDb,operator?.writeDb].some(db=>db===sellerDb)))throw Error('Missing isolated seller administration port');
  const seller=sellerDb?maakSellerAdminTransportReview({...shared,enabled:true,lookup,db:sellerDb,isAdmin:async(actor)=>{
   try{const {rows}=await sellerDb.query(SELLER_ADMIN_REVIEW_SQL.intakeSummary,[actor]);const row=rows[0];return rows.length===1&&!!row&&typeof row==='object'&&'result' in row&&!!row.result&&typeof row.result==='object'&&'teBeoordelen' in row.result&&Number.isSafeInteger(row.result.teBeoordelen)&&Number(row.result.teBeoordelen)>=0;}catch{return false;}
  }}):undefined;
  const typed=(deps.typedRuntimeReview||deps.typedRuntimeProduction)?maakTypedRuntimePort(dbs.legal,dbs.publication):undefined;
  const blocked=()=>{throw Object.assign(Error('Separate release authorization required'),{code:'42501'});};
  return {
   internal:maakInternalPublicationHttp({...shared,...admin.legal,...proofReview,typedRuntimeProduction:deps.typedRuntimeProduction===true,typedObjectConfigReview:typed?.config,typedPublication:typed?.publication,typedRuntimeMode:typed?.mode,pilotDocumentReview:deps.typedRuntimeProduction&&PILOT_DOCUMENT_REVIEW_APPROVED?typed?.documentReview:undefined,operatorReview,operatorProduction:deps.operatorProduction===true,legalConceptOnly:reviewRegistrationProofs==='production-candidate',roleDraftReview,roleDraftProduction:!!deps.roleDraftProduction,brokerageReview,brokerageProduction:!!deps.brokerageProduction,
    // Legal document activation and creation of external mandate links require
    // separate release review; reading these workspaces is still supported.
    platformActivation:(actor,cmd)=>cmd.actie==='lezen'?admin.legal.platformActivation(actor,cmd):blocked(),
    sellerOrigin,invite:(actor,cmd,hash)=>cmd.actie==='uitnodigen'?blocked():admin.invite(actor,cmd,hash),
    accountInbox:maakAccountInboxService({...admin.inbox,externalIssuer,verifyApplicant:lookup}),
    onboardingReview:admin.review,receipts:history.relation,history:history.object,
    execute:maakFreshWorkspacePort(dbs.publication),followup:maakFreshFollowupPort(dbs.followup)}),
   contact:maakContactControlHttp({...shared,db:dbs.account}),seller
  };
 }
 return async(r:Request)=>{
  try{
   const u=new URL(r.url);
   const allowedPath=paths.has(u.pathname)||!!(deps.sellerWorkspace&&u.pathname==='/api/internal/connect/verkopers-review')||!!((deps.operatorReview||deps.operatorProduction)&&u.pathname==='/api/internal/connect/bedrijfsconcept')||!!((deps.brokerageReview||deps.brokerageProduction)&&u.pathname==='/api/internal/connect/commerciele-afspraken')||!!((deps.roleDraftReview||deps.roleDraftProduction)&&u.pathname==='/api/internal/connect/bemiddelingsrol');
   if(u.origin!==crmOrigin||u.search||u.hash||!allowedPath||(deps.roleDraftProduction&&u.pathname!=='/api/internal/connect/bemiddelingsrol')||(deps.operatorProduction&&u.pathname!=='/api/internal/connect/bedrijfsconcept'))return reject(404);
   if(r.method!=='POST')return reject(405);
   if(r.headers.get('Origin')!==crmOrigin)return reject(403);
   if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(r.headers.get('Authorization')??'')||(r.headers.get('Authorization')??'').length>8199)return reject(401);
   handlers??=build();
   const handler=u.pathname==='/api/internal/connect/verkopers-review'?handlers.seller:u.pathname.endsWith('/contacttoegang')?handlers.contact:handlers.internal;
   if(!handler)return reject(503);
   const result=await handler(r);
   if(result.status<200||(result.status>=300&&result.status<400)||result.headers.has('Location'))return reject(503);
   const h=new Headers(headers);
   for(const name of ['Content-Type','Content-Disposition','Content-Length']){const v=result.headers.get(name);if(v!==null)h.set(name,v);}
   return new Response(result.body,{status:result.status,headers:h});
  }catch{return reject(503);}
 };
}
