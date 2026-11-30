import {maakConnectStagingRouter,type StagingHandlers} from './connectStagingRouter';
import {maakSupabaseIdentityVerifier} from './identityVerifier';
import {maakStagingApplicantLookup} from './applicantDirectory';
import {maakAccountInboxService} from './accountInboxService';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakVersionedTermsHttp} from './versionedTermsHttp';
import {maakStatusHttpCore} from './statusHttpCore';
import {maakAgreementHttp} from './agreementHttp';
import {maakBrochureHttp} from './brochureHttp';
import {maakMandateLinkHttp} from './mandateLinkHttp';

type RouterConfig=Parameters<typeof maakConnectStagingRouter>[0];
type InternalDeps=Parameters<typeof maakInternalPublicationHttp>[0];
type TermsDeps=Parameters<typeof maakVersionedTermsHttp>[0];
type StatusDeps=Parameters<typeof maakStatusHttpCore>[0];
type ActionsDeps=Parameters<typeof maakAgreementHttp>[0];
type BrochureDeps=Parameters<typeof maakBrochureHttp>[0];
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
type StagingPorts={
 allowRequest:(request:Request)=>Promise<boolean>;
 statusDb:StatusDeps['db'];
 internal:Omit<InternalDeps,'origin'|'internalIssuer'|'externalIssuer'|'verify'|'allowRequest'|'accountInbox'|'onboardingReview'|'sellerOrigin'>;
 inbox:Omit<InboxDeps,'externalIssuer'|'verifyApplicant'>;
 // Factory must bind the restricted, verified-source review commands. It
 // must not invoke legacy approval with a boolean identity assertion.
 bindVerifiedReview:(verifyApplicant:VerifyApplicant)=>NonNullable<InternalDeps['onboardingReview']>;
 terms:Omit<TermsDeps,'origin'|'internalIssuer'|'externalIssuer'|'verify'|'allowRequest'>;
 actions:ActionsDeps['execute'];
 brochure:BrochureDeps['readBrochure'];
 seller:MandateDeps['execute'];
 // The versioned list/detail/media adapters are still explicitly injected;
 // a missing adapter cannot fall back to the old workflow.
 offers?:Pick<StagingHandlers,'offerList'|'offerDetail'|'media'>;
};
/** Server-only, default-off by deployment configuration. No routes are
 * registered by import and no cloud credentials or connections are inferred. */
export function maakConnectStagingComposition(config:ConnectStagingConfig,ports:StagingPorts){
 const {internalIssuer,externalIssuer}=assertConnectStagingTargets(config);
 if(typeof ports.allowRequest!=='function'||typeof ports.bindVerifiedReview!=='function')throw Error('Missing required staging boundary');
 const verifyInternal=maakSupabaseIdentityVerifier({issuer:internalIssuer,publishableKey:config.crm.publishableKey});
 const verifyExternal=maakSupabaseIdentityVerifier({issuer:externalIssuer,publishableKey:config.external.publishableKey});
 const verifyApplicant=maakStagingApplicantLookup({enabled:true,externalIssuer,internalIssuer,externalSecret:config.external.serverSecret});
 const allowRequest=async(request:Request)=>{try{return await ports.allowRequest(request)===true;}catch{return false;}};
 const external={origin:config.origins.portal,externalIssuer,internalIssuer,verify:verifyExternal,allowRequest};
 const internal={origin:config.origins.crm,externalIssuer,internalIssuer,verify:verifyInternal,allowRequest};
 const review=ports.bindVerifiedReview(verifyApplicant);
 if(typeof review!=='function')throw Error('Missing verified source review');
 const handlers:StagingHandlers={
  ...ports.offers,
  status:maakStatusHttpCore({config:{enabled:true,portalIssuer:externalIssuer,crmIssuer:internalIssuer},portalOrigin:config.origins.portal,db:ports.statusDb,allowRequest,verifieerPortalToken:verifyExternal}),
  internal:maakInternalPublicationHttp({...ports.internal,...internal,accountInbox:maakAccountInboxService({...ports.inbox,externalIssuer,verifyApplicant}),onboardingReview:review,sellerOrigin:config.origins.seller}),
  terms:maakVersionedTermsHttp({...ports.terms,...external}),
  objectActions:maakAgreementHttp({...external,execute:ports.actions}),
  brochure:maakBrochureHttp({...external,readBrochure:ports.brochure}),
  sellerMandate:maakMandateLinkHttp({origin:config.origins.seller,allowRequest,execute:ports.seller}),
 };
 return maakConnectStagingRouter(config,handlers);
}
