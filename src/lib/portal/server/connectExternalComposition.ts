import {maakOwnRegistrationProofReview,assertSyntheticProofReviewOrigin,assertProductionProofTarget,maakOwnRegistrationProofProduction,type RegistrationProofMode} from './pilotRegistrationProofReview';
import {maakPilotOnboardingHttp} from './pilotOnboardingHttp';
import type {PilotLegalDocuments} from '../../../../portal/pilotLegalContract';
import {maakConnectRateLimit} from './connectRateLimit';
import {maakSupabaseIdentityVerifier,maakLiveSessionCheck} from './identityVerifier';
import {maakStagingApplicantLookup} from './applicantDirectory';
import {maakStatusHttpCore} from './statusHttpCore';
import {maakVersionedOfferHttp} from './versionedOfferHttp';
import {maakVersionedTermsHttp} from './versionedTermsHttp';
import {maakAgreementHttp,maakVersionedActionExecutor} from './agreementHttp';
import {maakPreferenceHttp} from './preferenceHttp';
import {maakMandateLinkHttp} from './mandateLinkHttp';
import {maakSellerDashboardTransportReview} from './sellerDashboardTransportReview';
import {maakFreshTermsPorts} from './freshTermsPorts';
import {maakFreshOwnReceiptPort,FRESH_LIVE_SQL} from './freshHistoryPorts';
import {maakFreshSellerPort} from './freshAdminPorts';
import {maakLiveCrmAccess,protectConnectAccess,type FreshHttpDb} from './connectStagingComposition';

export const EXTERNAL_HTTP_PORTS=['status','live','session','budget','offer','action','terms','onboarding','receipt','seller','preferences'] as const;
export type ExternalHttpPort=typeof EXTERNAL_HTTP_PORTS[number];
export type ExternalHttpDbs=Record<ExternalHttpPort,FreshHttpDb>;
export function assertExternalHttpPorts(dbs:ExternalHttpDbs){
 if(!dbs||Object.keys(dbs).length!==EXTERNAL_HTTP_PORTS.length||EXTERNAL_HTTP_PORTS.some(k=>!Object.prototype.hasOwnProperty.call(dbs,k)||typeof dbs[k]?.query!=='function')||new Set(EXTERNAL_HTTP_PORTS.map(k=>dbs[k])).size!==EXTERNAL_HTTP_PORTS.length)throw Error('Missing, shared or non-external database port');
}
type Config={crmProjectRef:string;externalProjectRef:string;crmOrigin:string;portalOrigin:string;externalPublishableKey:string;externalSecret:string};
const ref=/^[a-z0-9]{20}$/;
const validOrigin=(s:string)=>{try{return new URL(s).origin===s&&new URL(s).protocol==='https:';}catch{return false;}};
const deny=(status:number)=>new Response(JSON.stringify({ok:false}),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
/** External-only handler composition. Hosting must independently enforce its
 * release boundary and authoritative activation on every request.
 * Uses the existing verified V1 adapters. No internal CRM/admin/worker port,
 * generic query, legacy fallback, or notification dispatch is included. */
export function maakCompleteFreshExternalComposition(config:Config,dbs:ExternalHttpDbs,trustedClientKey:(r:Request)=>Promise<string|null>,authorizeIdentity?:(identity:import('../accountToegang').VerifiedPortalIdentity)=>boolean,pilotDocuments?:PilotLegalDocuments,reviewRegistrationProofs?:RegistrationProofMode,sellerWorkspace?:{db:Parameters<typeof maakSellerDashboardTransportReview>[0]['db'];authorizeIdentity?:(identity:import('../accountToegang').VerifiedPortalIdentity)=>boolean;legalDocuments?:PilotLegalDocuments}){
 if(typeof window!=='undefined'||!ref.test(config.crmProjectRef)||!ref.test(config.externalProjectRef)||config.crmProjectRef===config.externalProjectRef||!validOrigin(config.crmOrigin)||!validOrigin(config.portalOrigin)||config.crmOrigin===config.portalOrigin)throw Error('Invalid external composition targets');
 assertExternalHttpPorts(dbs);
 if(reviewRegistrationProofs===true){assertSyntheticProofReviewOrigin(config.portalOrigin);assertSyntheticProofReviewOrigin(config.crmOrigin);if(!pilotDocuments||typeof authorizeIdentity!=='function')throw Error('Restricted pilot proof review required');}
 if(reviewRegistrationProofs==='production-candidate'){assertProductionProofTarget(config);if(!pilotDocuments||typeof authorizeIdentity!=='function')throw Error('Restricted production pilot required');}
 const internalIssuer='https://'+config.crmProjectRef+'.supabase.co/auth/v1',externalIssuer='https://'+config.externalProjectRef+'.supabase.co/auth/v1';
 const verifyProvider=maakSupabaseIdentityVerifier({issuer:externalIssuer,publishableKey:config.externalPublishableKey,sessionActive:maakLiveSessionCheck(dbs.session,externalIssuer),includeSession:!!sellerWorkspace});
 // Apply the host's additional identity restriction after signature, verified
 // email and live-session checks, before registration or any domain SQL.
 const verify=async(token:string)=>{
  const identity=await verifyProvider(token);
  return identity&&(!authorizeIdentity||authorizeIdentity(identity)===true)?identity:null;
 };
 const lookup=maakStagingApplicantLookup({enabled:true,internalIssuer,externalIssuer,externalSecret:config.externalSecret});
 const origins={crm:config.crmOrigin,portal:config.portalOrigin,seller:config.portalOrigin};
 const rate=maakConnectRateLimit({origins,db:dbs.budget,trustedClientKey,sellerWorkspace:!!sellerWorkspace});
 const decisions=new WeakMap<Request,Promise<boolean>>();
 const allowRequest=(r:Request)=>{
  const prior=decisions.get(r);if(prior)return prior;
  const decision=Promise.resolve().then(()=>rate(r)).then(v=>v===true,()=>false);
  decisions.set(r,decision);return decision;
 };
 const live=maakLiveCrmAccess(dbs.live,externalIssuer,lookup,FRESH_LIVE_SQL);
 const deps={origin:config.portalOrigin,externalIssuer,internalIssuer,verify,lookup,allowRequest};
 const protect=(handler:(r:Request)=>Promise<Response>)=>protectConnectAccess(handler,verify,externalIssuer,live,allowRequest);
 const offers=maakVersionedOfferHttp({...deps,db:dbs.offer});
 const legal=maakFreshTermsPorts({externalIssuer,lookup,termsDb:dbs.terms,onboardingDb:dbs.onboarding});
 const proofReview=reviewRegistrationProofs===true?maakOwnRegistrationProofReview({origin:config.portalOrigin,externalIssuer,lookup,receiptDb:dbs.receipt}):reviewRegistrationProofs==='production-candidate'?maakOwnRegistrationProofProduction({externalIssuer,lookup,receiptDb:dbs.receipt}):{};
 const terms=maakVersionedTermsHttp({...deps,...legal,...proofReview,receipts:maakFreshOwnReceiptPort({externalIssuer,lookup,receiptDb:dbs.receipt})});
 const protectedTerms=protect(terms);
 const registration=pilotDocuments?maakPilotOnboardingHttp({...deps,documents:pilotDocuments,db:dbs.onboarding}):terms;
 if(sellerWorkspace&&(!sellerWorkspace.db||typeof sellerWorkspace.db.query!=='function'||Object.values(dbs).some(db=>db===sellerWorkspace.db)))throw Error('Missing isolated seller workspace port');
 // A separately enabled seller workspace may have a different identity policy.
 // The provider proof, authoritative session check, applicant lookup and SQL
 // authorization are identical. An investor request can never use this verifier.
 const sellerVerify=sellerWorkspace?.authorizeIdentity?async(token:string)=>{
  const identity=await verifyProvider(token);
  return identity&&sellerWorkspace.authorizeIdentity!(identity)===true?identity:null;
 }:verify;
 const sellerHandler=sellerWorkspace?maakSellerDashboardTransportReview({...deps,verify:sellerVerify,enabled:true,db:sellerWorkspace.db,legalDocuments:sellerWorkspace.legalDocuments}):undefined;
 const handlers=new Map<string,(r:Request)=>Promise<Response>>([
  ['/api/portal/account/status',maakStatusHttpCore({config:{enabled:true,portalIssuer:externalIssuer,crmIssuer:internalIssuer},portalOrigin:config.portalOrigin,db:dbs.status,allowRequest,verifieerPortalToken:verify,controleerActueleToegang:live})],
  ['/api/portal/aanbod',protect(offers.offerList)],['/api/portal/aanbod/detail',protect(offers.offerDetail)],
  ['/api/portal/aanbod/brochure',protect(offers.brochure)],['/api/portal/aanbod/media',protect(offers.media)],
  ['/api/portal/voorwaarden',protect(maakAgreementHttp({...deps,execute:maakVersionedActionExecutor(dbs.action,externalIssuer,lookup)}))],
  ['/api/portal/voorkeuren',maakPreferenceHttp({...deps,db:dbs.preferences})],
  ['/api/verkoper/mandaat',maakMandateLinkHttp({origin:config.portalOrigin,allowRequest,execute:maakFreshSellerPort(dbs.seller)})],
  ...['registratie','registratie-pdf','platform','platform-pdf','object','historie','bewijs-pdf'].map((k):[string,(r:Request)=>Promise<Response>]=>['/api/portal/akkoorden/'+k,k==='registratie'?registration:k==='registratie-pdf'?terms:protectedTerms])
 ]);
 if(sellerHandler)for(const path of ['/api/verkoper/dashboard','/api/verkoper/toegang-aanvragen','/api/verkoper/foto','/api/verkoper/berichten','/api/verkoper/objectaanmelding','/api/verkoper/objectaanmelding/bestanden'])handlers.set(path,sellerHandler);
 return async(r:Request)=>{
  try{
   const url=new URL(r.url),handler=handlers.get(url.pathname);
   if(!handler||url.origin!==config.portalOrigin)return deny(404);
   if(r.method!=='POST')return deny(405);
   if(r.headers.get('Origin')!==config.portalOrigin)return deny(403);
   return await handler(r);
  }catch{return deny(503);}
 };
}
