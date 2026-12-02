import {maakConnectRateLimit} from './connectRateLimit';
import {maakConnectStagingRouter,type StagingHandlers} from './connectStagingRouter';
import {maakSupabaseIdentityVerifier,maakLiveSessionCheck} from './identityVerifier';
import {maakStagingApplicantLookup} from './applicantDirectory';
import {maakAccountInboxService} from './accountInboxService';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakVersionedTermsHttp} from './versionedTermsHttp';
import {maakStatusHttpCore} from './statusHttpCore';
import {maakAgreementHttp,maakVersionedActionExecutor} from './agreementHttp';
import {maakContactControlHttp,type ContactControlDb} from './contactControlHttp';
import {maakPreferenceHttp,type PreferenceDb} from './preferenceHttp';
import {maakMandateLinkHttp} from './mandateLinkHttp';
import {maakVersionedOfferHttp,type VersionedOfferDb} from './versionedOfferHttp';
import type {VerifiedPortalIdentity} from '../accountToegang';
import {normalizedEmail} from './crmPartyMatch';
import {maakFreshTermsPorts,type FreshTermsDb} from './freshTermsPorts';
import {maakFreshHistoryPorts,FRESH_LIVE_SQL,type FreshHistoryDb} from './freshHistoryPorts';
import {maakFreshAdminPorts,maakFreshWorkspacePort,maakFreshFollowupPort,type FreshAdminDb} from './freshAdminPorts';
import type {RegistrationQuery} from './accountStatusDb';

type RouterConfig=Parameters<typeof maakConnectStagingRouter>[0];
type InternalDeps=Parameters<typeof maakInternalPublicationHttp>[0];
type TermsDeps=Parameters<typeof maakVersionedTermsHttp>[0];
type StatusDeps=Parameters<typeof maakStatusHttpCore>[0];
type MandateDeps=Parameters<typeof maakMandateLinkHttp>[0];
type InboxDeps=Parameters<typeof maakAccountInboxService>[0];
type VerifyApplicant=ReturnType<typeof maakStagingApplicantLookup>;
type ProviderConfig={projectRef:string;publishableKey:string};
export type ConnectStagingConfig=RouterConfig&{
 crm:ProviderConfig;
 external:ProviderConfig&{serverSecret:string};
 databaseProjectRef:string;
 reservedProjectRefs:readonly string[];
 approvedStagingProjectRefs:readonly string[];
};
const ref=/^[a-z0-9]{20}$/;
const issuer=(p:string)=>'https://'+p+'.supabase.co/auth/v1';
/** Validate project separation before constructing auth clients. The operator
 * must independently verify project ownership and database connection target;
 * a declaration alone is not proof of actual cloud isolation. */
export function assertConnectStagingTargets(config:ConnectStagingConfig){
 if(typeof window!=='undefined'||config.environment!=='staging'||config.enabled!==true)throw Error('Staging server disabled');
 const {crm,external,databaseProjectRef,reservedProjectRefs,approvedStagingProjectRefs}=config;
 if(![crm.projectRef,external.projectRef,databaseProjectRef,...reservedProjectRefs,...approvedStagingProjectRefs].every(p=>ref.test(p))||
 crm.projectRef===external.projectRef||databaseProjectRef!==crm.projectRef||
 !reservedProjectRefs.length||new Set(approvedStagingProjectRefs).size!==2||
 !approvedStagingProjectRefs.includes(crm.projectRef)||!approvedStagingProjectRefs.includes(external.projectRef)||
 [crm.projectRef,external.projectRef,databaseProjectRef].some(p=>reservedProjectRefs.includes(p)))throw Error('Unapproved or shared staging project');
 if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(crm.publishableKey)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(external.publishableKey)||!/^sb_secret_[A-Za-z0-9_-]+$/.test(external.serverSecret)||crm.publishableKey===external.publishableKey)throw Error('Invalid staging identity credentials');
 // Router validates exact HTTPS origins and excludes known production origins.
 maakConnectStagingRouter(config,{});
 return {internalIssuer:issuer(crm.projectRef),externalIssuer:issuer(external.projectRef)};
}
export type LiveAccessCheck=(identity:VerifiedPortalIdentity)=>Promise<boolean>;
/** Read-only current access check, independent of registration. No cached approval.
 * The port must check current CRM relation/contact and session policy; every
 * sensitive database operation must still enforce authorization atomically. */
export function protectConnectAccess(handler:(r:Request)=>Promise<Response>,verify:(token:string)=>Promise<VerifiedPortalIdentity|null>,issuer:string,check:LiveAccessCheck,allowRequest?:(r:Request)=>Promise<boolean>){
 return async(r:Request)=>{
  const deny=(status:number)=>new Response(JSON.stringify({ok:false}),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'}});
  try{
   const token=(r.headers.get('Authorization')??'').match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i)?.[1];
   if(!token)return deny(401);
   if(allowRequest&&await allowRequest(r)!==true)return deny(429);
   const identity=await verify(token);
   if(!identity||identity.issuer!==issuer||identity.emailVerified!==true||!identity.subject)return deny(401);
   if(await check(identity)!==true)return deny(403);
   return await handler(r);
  }catch{return deny(503);}
 };
}
export const LIVE_ACCESS_SQL='select bito_portal_private.runtime_live_access($1::text,$2::text,$3::text) as allowed';
/** A dedicated least-privilege query connection; do not use registration or admin credentials. */
export function maakLiveCrmAccess(db:RegistrationQuery,externalIssuer:string,lookup:VerifyApplicant,statement:typeof LIVE_ACCESS_SQL|typeof FRESH_LIVE_SQL=LIVE_ACCESS_SQL):LiveAccessCheck{
 return async identity=>{
  if(identity.issuer!==externalIssuer||identity.emailVerified!==true||!identity.subject||identity.subject.length>255)return false;
  const current=await lookup(identity.issuer,identity.subject);
  const email=current?.issuer===identity.issuer&&current.subject===identity.subject&&current.emailVerified===true?normalizedEmail(current.email):null;
  if(!email)return false;
  const {rows}=await db.query(statement,[identity.issuer,identity.subject,email]);
  if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('allowed' in rows[0])||typeof rows[0].allowed!=='boolean')throw Error('Invalid live access response');
  return rows[0].allowed;
 };
}
type StagingPorts={
 // Required; never reuse the registration query, which can create accounts.
 liveAccessDb:RegistrationQuery;
 // Authoritative external-provider session store, not a local token cache.
 externalSessionDb:RegistrationQuery;
 allowRequest:(request:Request)=>Promise<boolean>;
 statusDb:StatusDeps['db'];
 internal:Omit<InternalDeps,'origin'|'internalIssuer'|'externalIssuer'|'verify'|'allowRequest'|'accountInbox'|'onboardingReview'|'sellerOrigin'>;
 inbox:Omit<InboxDeps,'externalIssuer'|'verifyApplicant'>;
 // Factory must bind the restricted, verified-source review commands. It
 // must not invoke legacy approval with a boolean identity assertion.
 bindVerifiedReview:(verifyApplicant:VerifyApplicant)=>NonNullable<InternalDeps['onboardingReview']>;
 terms:Omit<TermsDeps,'origin'|'internalIssuer'|'externalIssuer'|'verify'|'allowRequest'>;
 // Explicit fresh legal transport; older fixture callbacks remain compatible.
 freshTermsDbs?:{termsDb:FreshTermsDb;onboardingDb:FreshTermsDb};
 freshHistoryDbs?:{receiptDb:FreshHistoryDb;historyDb:FreshHistoryDb};
 freshLiveAccess?:true;
 freshWorkspaceDb?:FreshAdminDb;
 freshFollowupDb?:FreshAdminDb;
 freshAdminDbs?:{accountDb:FreshAdminDb;legalDb:FreshAdminDb;mandateDb:FreshAdminDb;sellerDb:FreshAdminDb};
 // Dedicated restricted V1 action role. No generic legacy command port.
 actionDb?:VersionedOfferDb;
 contactControlDb?:ContactControlDb;
 preferenceDb?:PreferenceDb;
 seller:MandateDeps['execute'];
 // Restricted V1 read-role connection; no arbitrary HTTP handler injection.
 offerDb?:VersionedOfferDb;
};
/** Server-only, default-off by deployment configuration. No routes are
 * registered by import and no cloud credentials or connections are inferred. */
export function maakConnectStagingComposition(config:ConnectStagingConfig,ports:StagingPorts){
 const {internalIssuer,externalIssuer}=assertConnectStagingTargets(config);
 if(typeof ports.allowRequest!=='function'||typeof ports.bindVerifiedReview!=='function'||typeof ports.externalSessionDb?.query!=='function'||ports.externalSessionDb===ports.liveAccessDb||ports.externalSessionDb===ports.statusDb||typeof ports.liveAccessDb?.query!=='function'||ports.liveAccessDb===ports.statusDb)throw Error('Missing required staging boundary');
 const verifyInternal=maakSupabaseIdentityVerifier({issuer:internalIssuer,publishableKey:config.crm.publishableKey});
 const verifyExternal=maakSupabaseIdentityVerifier({issuer:externalIssuer,publishableKey:config.external.publishableKey,sessionActive:maakLiveSessionCheck(ports.externalSessionDb,externalIssuer)});
 const verifyApplicant=maakStagingApplicantLookup({enabled:true,externalIssuer,internalIssuer,externalSecret:config.external.serverSecret});
 const rateDecisions=new WeakMap<Request,Promise<boolean>>();
 const allowRequest=(request:Request)=>{
  const existing=rateDecisions.get(request);if(existing)return existing;
  const decision=Promise.resolve().then(()=>ports.allowRequest(request)).then(v=>v===true,()=>false);
  rateDecisions.set(request,decision);return decision;
 };
 const external={origin:config.origins.portal,externalIssuer,internalIssuer,verify:verifyExternal,allowRequest};
 const internal={origin:config.origins.crm,externalIssuer,internalIssuer,verify:verifyInternal,allowRequest};
 const review=ports.bindVerifiedReview(verifyApplicant);
 if(typeof review!=='function')throw Error('Missing verified source review');
 const liveAccess=maakLiveCrmAccess(ports.liveAccessDb,externalIssuer,verifyApplicant,ports.freshLiveAccess?FRESH_LIVE_SQL:LIVE_ACCESS_SQL);
 const protect=(handler:NonNullable<StagingHandlers['offerList']>)=>protectConnectAccess(handler,verifyExternal,externalIssuer,liveAccess,allowRequest);
 if(ports.offerDb&&(ports.offerDb===ports.statusDb||ports.offerDb===ports.liveAccessDb||ports.offerDb===ports.externalSessionDb))throw Error('Shared V1 offer database port');
 const offers=ports.offerDb?maakVersionedOfferHttp({...external,lookup:verifyApplicant,db:ports.offerDb}):undefined;
 if(ports.actionDb&&(ports.actionDb===ports.statusDb||ports.actionDb===ports.liveAccessDb||ports.actionDb===ports.externalSessionDb||ports.actionDb===ports.offerDb))throw Error('Shared V1 action database port');
 const actions=ports.actionDb?maakVersionedActionExecutor(ports.actionDb,externalIssuer,verifyApplicant):undefined;
 if(ports.contactControlDb&&[ports.statusDb,ports.liveAccessDb,ports.externalSessionDb,ports.offerDb,ports.actionDb].some(db=>db===ports.contactControlDb))throw Error('Shared contact control database port');
 if(ports.preferenceDb&&[ports.statusDb,ports.liveAccessDb,ports.externalSessionDb,ports.offerDb,ports.actionDb,ports.contactControlDb].some(db=>db===ports.preferenceDb))throw Error('Shared preference database port');
 let termsPorts=ports.terms;
 if(ports.freshTermsDbs){
  const {termsDb,onboardingDb}=ports.freshTermsDbs;
  const other=[ports.statusDb,ports.liveAccessDb,ports.externalSessionDb,ports.offerDb,ports.actionDb,ports.contactControlDb,ports.preferenceDb];
  if(other.some(db=>db===termsDb||db===onboardingDb))throw Error('Shared fresh legal database port');
  termsPorts={...ports.terms,...maakFreshTermsPorts({externalIssuer,lookup:verifyApplicant,termsDb,onboardingDb})};
 }
 let internalPorts=ports.internal;
 if(ports.freshHistoryDbs){
  const {receiptDb,historyDb}=ports.freshHistoryDbs;
  const other=[ports.statusDb,ports.liveAccessDb,ports.externalSessionDb,ports.offerDb,ports.actionDb,ports.contactControlDb,ports.preferenceDb,ports.freshTermsDbs?.termsDb,ports.freshTermsDbs?.onboardingDb];
  if(other.some(db=>db===receiptDb||db===historyDb))throw Error('Shared fresh history database port');
  const h=maakFreshHistoryPorts({externalIssuer,lookup:verifyApplicant,receiptDb,historyDb});
  termsPorts={...termsPorts,receipts:h.own};
  internalPorts={...ports.internal,receipts:h.relation,history:h.object};
 }
 let inboxPorts=ports.inbox,reviewPort=review,sellerPort=ports.seller,contactPort=ports.contactControlDb;
 if(ports.freshAdminDbs){
  const ds=ports.freshAdminDbs;
  const other=[ports.statusDb,ports.liveAccessDb,ports.externalSessionDb,ports.offerDb,ports.actionDb,ports.contactControlDb,ports.preferenceDb,ports.freshTermsDbs?.termsDb,ports.freshTermsDbs?.onboardingDb,ports.freshHistoryDbs?.receiptDb,ports.freshHistoryDbs?.historyDb];
  if(Object.values(ds).some(db=>other.some(existing=>existing===db)))throw Error('Shared fresh admin database port');
  const admin=maakFreshAdminPorts({...ds,externalIssuer,lookup:verifyApplicant});
  inboxPorts=admin.inbox;reviewPort=admin.review;sellerPort=admin.seller;contactPort=ds.accountDb;
  internalPorts={...internalPorts,...admin.legal,invite:admin.invite};
 }
 if(ports.freshWorkspaceDb){
  const ds=[ports.statusDb,ports.liveAccessDb,ports.externalSessionDb,ports.offerDb,ports.actionDb,ports.contactControlDb,ports.preferenceDb,ports.freshTermsDbs?.termsDb,ports.freshTermsDbs?.onboardingDb,ports.freshHistoryDbs?.receiptDb,ports.freshHistoryDbs?.historyDb,...Object.values(ports.freshAdminDbs??{})];
  if(ds.some(db=>db===ports.freshWorkspaceDb))throw Error('Shared publication workspace port');
  internalPorts={...internalPorts,execute:maakFreshWorkspacePort(ports.freshWorkspaceDb)};
 }
 if(ports.freshFollowupDb){
  const ds=[ports.statusDb,ports.liveAccessDb,ports.externalSessionDb,ports.offerDb,ports.actionDb,ports.contactControlDb,ports.preferenceDb,ports.freshTermsDbs?.termsDb,ports.freshTermsDbs?.onboardingDb,ports.freshHistoryDbs?.receiptDb,ports.freshHistoryDbs?.historyDb,ports.freshWorkspaceDb,...Object.values(ports.freshAdminDbs??{})];
  if(ds.some(db=>db===ports.freshFollowupDb))throw Error('Shared followup database port');
  internalPorts={...internalPorts,followup:maakFreshFollowupPort(ports.freshFollowupDb)};
 }
 const handlers:StagingHandlers={
  preferences:ports.preferenceDb?maakPreferenceHttp({...external,lookup:verifyApplicant,db:ports.preferenceDb}):undefined,
  contactControl:contactPort?maakContactControlHttp({...internal,db:contactPort}):undefined,
  offerList:offers?protect(offers.offerList):undefined,
  offerDetail:offers?protect(offers.offerDetail):undefined,
  media:offers?protect(offers.media):undefined,
  status:maakStatusHttpCore({config:{enabled:true,portalIssuer:externalIssuer,crmIssuer:internalIssuer},portalOrigin:config.origins.portal,db:ports.statusDb,allowRequest,verifieerPortalToken:verifyExternal,controleerActueleToegang:liveAccess}),
  internal:maakInternalPublicationHttp({...internalPorts,...internal,accountInbox:maakAccountInboxService({...inboxPorts,externalIssuer,verifyApplicant}),onboardingReview:reviewPort,sellerOrigin:config.origins.seller}),
  terms:maakVersionedTermsHttp({...termsPorts,...external}),
  objectActions:actions?protect(maakAgreementHttp({...external,execute:actions})):undefined,
  brochure:offers?protect(offers.brochure):undefined,
  sellerMandate:maakMandateLinkHttp({origin:config.origins.seller,allowRequest,execute:sellerPort}),
 };
 const terms=handlers.terms!;
 const protectedTerms=protect(terms);
 handlers.terms=request=>{const path=new URL(request.url).pathname;return path==='/api/portal/akkoorden/registratie'||path==='/api/portal/akkoorden/registratie-pdf'?terms(request):protectedTerms(request);};
 return maakConnectStagingRouter(config,handlers);
}

/** Complete fresh-only assembly. The hosting adapter must supply separately
 * authenticated database connections and a trusted ingress key. No legacy
 * fixture callback is reachable; missing ports fail startup, not individual requests.
 * Deliberately separate from production and from worker scheduling.
 */
export const FRESH_HTTP_PORTS=['status','live','session','budget','offer','action','terms','onboarding','receipt','history','account','legal','mandate','seller','publication','followup','preferences'] as const;
export type FreshHttpPort=typeof FRESH_HTTP_PORTS[number];
export type FreshHttpDb={query:(sql:string,values:readonly(string|number|boolean|null)[])=>Promise<{rows:unknown[]}>};
export function assertFreshHttpPorts(dbs:Record<FreshHttpPort,FreshHttpDb>){
 if(!dbs||Object.keys(dbs).length!==FRESH_HTTP_PORTS.length||FRESH_HTTP_PORTS.some(k=>!Object.hasOwn(dbs,k)||typeof dbs[k]?.query!=='function')||new Set(FRESH_HTTP_PORTS.map(k=>dbs[k])).size!==FRESH_HTTP_PORTS.length)throw Error('Missing or shared fresh HTTP database port');
}
export function maakCompleteFreshStagingComposition(config:ConnectStagingConfig,dbs:Record<FreshHttpPort,FreshHttpDb>,trustedClientKey:(request:Request)=>Promise<string|null>){
 assertConnectStagingTargets(config);
 assertFreshHttpPorts(dbs);
 const unavailable=async():Promise<never>=>{throw Error('Legacy Connect transport disabled');};
 return maakConnectStagingComposition(config,{
  statusDb:dbs.status,liveAccessDb:dbs.live,externalSessionDb:dbs.session,
  allowRequest:maakConnectRateLimit({origins:config.origins,db:dbs.budget,trustedClientKey}),
  internal:{execute:unavailable},inbox:{rows:unavailable,contacts:unavailable,transition:unavailable},bindVerifiedReview:()=>unavailable,
  terms:{platform:unavailable,object:unavailable},seller:unavailable,
  freshLiveAccess:true,freshTermsDbs:{termsDb:dbs.terms,onboardingDb:dbs.onboarding},
  freshHistoryDbs:{receiptDb:dbs.receipt,historyDb:dbs.history},
  freshAdminDbs:{accountDb:dbs.account,legalDb:dbs.legal,mandateDb:dbs.mandate,sellerDb:dbs.seller},
  freshWorkspaceDb:dbs.publication,freshFollowupDb:dbs.followup,
  offerDb:dbs.offer,actionDb:dbs.action,preferenceDb:dbs.preferences
 });
}
