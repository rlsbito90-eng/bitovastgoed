import {APPROVED_PRODUCTION_IDENTITY as brokerageTarget} from '../../../../portal-server/production-boundary.mjs';
import {roleDraftCommand,validateRoleDraftResult,type RoleDraftCommand} from '../brokerageRoleDraftContract';
import {brokerageCommand,validateBrokerageResult,type BrokerageCommand} from '../brokerageRegisterContract';
import {addRegistrationProofRefs} from './pilotRegistrationProofRefs';
import {relationRegistrationProofDownload} from '../../../../portal/pilotRegistrationProofDownload';
import {publicatieRequestSchema,publicatieWorkspaceSchema,type PublicatieRequest} from '../connectPublicatieClient';
import {historyRequest,historyPage,historyProof,type HistoryRequest} from '../agreementHistory';
import {followupRequest,followupPage,type FollowupRequest} from '../interestFollowup';
import {inviteRequest,inviteWorkspace,type InviteRequest} from '../mandateInvite';
import {newMandateToken,hashMandateToken} from './mandateLinkHttp';
import {templateCommandSchema,templateWorkspaceSchema,matchesTemplateCommand,type TemplateCommand,documentAdminCommandSchema,documentHistorySchema,documentReleaseSchema,type DocumentAdminCommand,platformActivationCommand,platformActivationStatus,platformActivationResult,type PlatformActivationCommand} from '../agreementTemplateClient';
import {relationReceiptCommand,relationReceiptDownload,receiptRows,paginateReceipts} from '../../../../portal/receiptContract';
import {agreementPdfResponse,renderAgreementReceipt,renderAgreementDocument} from './agreementPdf';
import {z} from 'zod';
import {objectConfigCommand,objectConfigWorkspace,matchesObjectConfig,type ObjectConfigCommand} from '../objectTermsConfigClient';
import {typedConfigCommand,typedConfigWorkspace,matchesTypedCommand,type TypedConfigCommand,type TypedRuntimeMode,TYPED_RUNTIME_MODE_HEADER} from '../typedObjectConfigReview';
import {TYPED_RUNTIME_PRODUCTION_APPROVED,PILOT_DOCUMENT_REVIEW_APPROVED} from '../../../../portal-server/production-typed-runtime-queries.mjs';
import {onboardingReviewCommand,onboardingReviewWorkspace,onboardingApproval,onboardingCorrection,reactivationWorkspace,reactivationResult,type OnboardingReviewCommand} from '../onboardingReviewClient';
import {inboxCommand,inboxPage,inboxTransition,transitionStatus,type InboxCommand} from '../accountInboxClient';
import type {VerifiedUser} from './identityVerifier';
import {operatorCommand,validateOperatorResult,type OperatorCommand} from '../legalDraftBundleOperatorProfile';
type Dependencies={pilotDocumentReview?:(actor:string,sessionId:string,command:TemplateCommand|DocumentAdminCommand)=>Promise<unknown>;operatorProduction?:boolean;operatorReview?:(actor:string,sessionId:string,command:OperatorCommand)=>Promise<unknown>;legalConceptOnly?:boolean;roleDraftProduction?:boolean;roleDraftReview?:(actor:string,sessionId:string,command:RoleDraftCommand)=>Promise<unknown>;brokerageProduction?:boolean;brokerageReview?:(actor:string,command:BrokerageCommand)=>Promise<unknown>;registrationRefs?:(actor:string,relationId:string,registration:string)=>Promise<unknown>;registrationProof?:(actor:string,relationId:string,proof:string)=>Promise<Response>;accountInbox?:(actor:string,command:InboxCommand)=>Promise<unknown>;onboardingReview?:(actor:string,command:OnboardingReviewCommand)=>Promise<unknown>;platformActivation?:(actor:string,command:PlatformActivationCommand)=>Promise<unknown>;objectConfig?:(actor:string,command:ObjectConfigCommand)=>Promise<unknown>;typedObjectConfigReview?:(actor:string,sessionId:string,command:TypedConfigCommand)=>Promise<unknown>;typedRuntimeProduction?:boolean;typedRuntimeMode?:()=>Promise<TypedRuntimeMode>;typedPublication?:(actor:string,sessionId:string,command:PublicatieRequest)=>Promise<unknown>;receipts?:(actor:string,relationId:string,cursor:string|null,proof?:string)=>Promise<unknown>;documents?:(actor:string,command:DocumentAdminCommand)=>Promise<unknown>;templates?:(actor:string,command:TemplateCommand)=>Promise<unknown>;sellerOrigin?:string;invite?:(actor:string,command:InviteRequest,hash:string|null)=>Promise<unknown>;origin:string;internalIssuer:string;externalIssuer:string;verify:(token:string)=>Promise<VerifiedUser|null>;allowRequest:(request:Request)=>Promise<boolean>;execute:(actor:string,command:PublicatieRequest)=>Promise<unknown>;history?:(actor:string,command:HistoryRequest)=>Promise<unknown>;followup?:(actor:string,command:FollowupRequest)=>Promise<unknown>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const issuer=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
const response=(status:number,body:unknown,mode?:TypedRuntimeMode)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',...(mode?{[TYPED_RUNTIME_MODE_HEADER]:mode}:{})}});
const fail=(status:number)=>response(status,{ok:false});
async function readBody(request:Request){
 if(request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()!=='application/json'||!request.body)throw Error('body');
 const reader=request.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let count=0,text='';
 try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>65536){await reader.cancel();throw Error('size');}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}finally{reader.releaseLock();}
}
export function maakInternalPublicationHttp(deps:Dependencies){
 if(!issuer.test(deps.internalIssuer)||!issuer.test(deps.externalIssuer)||deps.internalIssuer===deps.externalIssuer||new URL(deps.origin).origin!==deps.origin||!deps.origin.startsWith('https://'))throw Error('Invalid internal configuration');
 return async(request:Request)=>{
  try{
   const url=new URL(request.url);
   const operator=url.pathname==='/api/internal/connect/bedrijfsconcept';
   if(operator&&(!deps.operatorReview||url.origin!==deps.origin||deps.brokerageProduction===true||deps.roleDraftProduction===true||!(deps.operatorProduction===true?(deps.legalConceptOnly===true&&deps.origin===brokerageTarget.crmOrigin&&deps.internalIssuer==='https://'+brokerageTarget.crmProjectRef+'.supabase.co/auth/v1'&&deps.externalIssuer==='https://'+brokerageTarget.externalProjectRef+'.supabase.co/auth/v1'):new URL(deps.origin).hostname.endsWith('.invalid'))))return fail(404);
   if(deps.operatorProduction===true&&!operator)return fail(404);
   const roleDraft=url.pathname==='/api/internal/connect/bemiddelingsrol';
   if(roleDraft&&(!deps.roleDraftReview||url.origin!==deps.origin||deps.brokerageProduction===true||!(deps.roleDraftProduction===true?(deps.origin===brokerageTarget.crmOrigin&&deps.internalIssuer==='https://'+brokerageTarget.crmProjectRef+'.supabase.co/auth/v1'&&deps.externalIssuer==='https://'+brokerageTarget.externalProjectRef+'.supabase.co/auth/v1'):new URL(deps.origin).hostname.endsWith('.invalid'))))return fail(404);
   if(deps.roleDraftProduction===true&&!roleDraft)return fail(404);
   const brokerage=url.pathname==='/api/internal/connect/commerciele-afspraken';
   if(brokerage&&(!deps.brokerageReview||url.origin!==deps.origin||!(deps.brokerageProduction===true?(deps.origin===brokerageTarget.crmOrigin&&deps.internalIssuer==='https://'+brokerageTarget.crmProjectRef+'.supabase.co/auth/v1'&&deps.externalIssuer==='https://'+brokerageTarget.externalProjectRef+'.supabase.co/auth/v1'):new URL(deps.origin).hostname.endsWith('.invalid'))))return fail(404);
   const accountInbox=url.pathname==='/api/internal/connect/accounts';
   if(accountInbox&&url.origin!==deps.origin)return fail(404);
   const onboardingReview=url.pathname==='/api/internal/connect/onboarding-review';
   if(onboardingReview&&url.origin!==deps.origin)return fail(404);
   const activation=url.pathname==='/api/internal/connect/platform-activering';
   if(activation&&url.origin!==deps.origin)return fail(404);
   const objectConfig=url.pathname==='/api/internal/connect/objectvoorwaarden';
   if(objectConfig&&url.origin!==deps.origin)return fail(404);
   const receiptPdf=url.pathname==='/api/internal/connect/relatieakkoord-pdf';
   const documentPdf=url.pathname==='/api/internal/connect/document-pdf';
   if((receiptPdf||documentPdf)&&url.origin!==deps.origin)return fail(404);
   const receipts=url.pathname==='/api/internal/connect/relatieakkoorden';
   if(receipts&&url.origin!==deps.origin)return fail(404);
   const documents=url.pathname==='/api/internal/connect/documenten';
   if(documents&&url.origin!==deps.origin)return fail(404);
   const templates=url.pathname==='/api/internal/connect/templates';
   if(templates&&url.origin!==deps.origin)return fail(404);
   const history=url.pathname==='/api/internal/connect/voorwaardenhistorie';
   const invite=url.pathname==='/api/internal/connect/mandaatlink';
   const followup=url.pathname==='/api/internal/connect/interesse';
   if((url.pathname!=='/api/internal/connect/publicatie'&&!history&&!followup&&!invite&&!templates&&!documents&&!receipts&&!receiptPdf&&!documentPdf&&!objectConfig&&!activation&&!onboardingReview&&!accountInbox&&!brokerage&&!roleDraft&&!operator)||url.search)return fail(404);
   if(request.method!=='POST')return fail(405);
   if(request.headers.get('Origin')!==deps.origin)return fail(403);
   const token=(request.headers.get('Authorization')??'').match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i)?.[1];
   if(!token)return fail(401);
   if(!await deps.allowRequest(request))return fail(429);
   const actor=await deps.verify(token);
   if(!actor||actor.issuer!==deps.internalIssuer||actor.emailVerified!==true||!uuid.test(actor.subject))return fail(401);
   if(operator){
    if(typeof actor.sessionId!=='string'||!uuid.test(actor.sessionId))return fail(401);
    let cmd;try{cmd=operatorCommand.parse(await readBody(request));}catch{return fail(400);}
    return response(200,validateOperatorResult(cmd,await deps.operatorReview!(actor.subject,actor.sessionId,cmd)));
   }
   if(roleDraft){if(typeof actor.sessionId!=='string'||!uuid.test(actor.sessionId))return fail(401);let cmd;try{cmd=roleDraftCommand.parse(await readBody(request));}catch{return fail(400);}return response(200,validateRoleDraftResult(cmd,await deps.roleDraftReview!(actor.subject,actor.sessionId,cmd)));}
   if(brokerage){let cmd;try{cmd=brokerageCommand.parse(await readBody(request));}catch{return fail(400);}if(deps.brokerageProduction===true&&cmd.actie==='registreren'&&(!['concept','voorgesteld'].includes(cmd.payload.status)||cmd.payload.evidence_reference!==null))return fail(403);return response(200,validateBrokerageResult(cmd,await deps.brokerageReview!(actor.subject,cmd)));}
   if(accountInbox){if(!deps.accountInbox)return fail(503);let cmd;try{cmd=inboxCommand.parse(await readBody(request));}catch{return fail(400);}const raw=await deps.accountInbox(actor.subject,cmd);if(cmd.actie==='lezen'){const w=inboxPage.parse(raw);return cmd.cursor&&w.items.some(x=>x.id<=cmd.cursor!)?fail(503):response(200,w);}const w=inboxTransition.parse(raw);return w.accountId===cmd.accountId&&w.revision===cmd.expectedRevision+1&&w.status===transitionStatus[cmd.statusActie]?response(200,w):fail(503);}
   if(onboardingReview){if(!deps.onboardingReview)return fail(503);let cmd;try{cmd=onboardingReviewCommand.parse(await readBody(request));}catch{return fail(400);}const raw=await deps.onboardingReview(actor.subject,cmd);if(cmd.actie==='heractivatie_lezen'){const w=reactivationWorkspace.parse(raw);return w.accountId===cmd.accountId?response(200,w):fail(503);}if(cmd.actie==='heractiveren'){const w=reactivationResult.parse(raw);return w.accountId===cmd.accountId&&w.revision===cmd.expectedRevision+1&&w.registratiebewijs===cmd.registratiebewijs&&w.akkoordbewijs===cmd.akkoordbewijs?response(200,w):fail(503);}if(cmd.actie==='lezen'){const result=onboardingReviewWorkspace.parse(raw);return result.accountId===cmd.accountId?response(200,result):fail(503);}if(cmd.actie==='correctie'){const result=onboardingCorrection.parse(raw);return result.accountId===cmd.accountId&&result.revision===cmd.expectedRevision+1&&result.vervangenBewijs===cmd.bewijs?response(200,result):fail(503);}const result=onboardingApproval.parse(raw);return result.accountId===cmd.accountId&&result.revision===cmd.expectedRevision+1&&result.registratiebewijs===cmd.bewijs?response(200,result):fail(503);}
   if(activation){if(!deps.platformActivation)return fail(503);let cmd;try{cmd=platformActivationCommand.parse(await readBody(request));}catch{return fail(400);}const raw=await deps.platformActivation(actor.subject,cmd);if(cmd.actie==='lezen')return response(200,platformActivationStatus.parse(raw));const result=platformActivationResult.parse(raw);return result.releaseId===cmd.releaseId&&result.hash===cmd.hash?response(200,result):fail(503);}
   let mode:TypedRuntimeMode|undefined;
   if((objectConfig||url.pathname==='/api/internal/connect/publicatie')&&(deps.typedRuntimeProduction||deps.typedObjectConfigReview||deps.typedPublication)){
    const review=!deps.typedRuntimeProduction&&new URL(deps.origin).hostname.endsWith('.invalid')&&deps.legalConceptOnly!==true;
    const production=deps.typedRuntimeProduction===true&&TYPED_RUNTIME_PRODUCTION_APPROVED&&deps.origin===brokerageTarget.crmOrigin&&deps.internalIssuer==='https://'+brokerageTarget.crmProjectRef+'.supabase.co/auth/v1'&&deps.externalIssuer==='https://'+brokerageTarget.externalProjectRef+'.supabase.co/auth/v1';
    if(!(review||production)||typeof actor.sessionId!=='string'||!uuid.test(actor.sessionId))return fail(403);
    if(production&&(!deps.typedRuntimeMode||!deps.typedPublication||!deps.typedObjectConfigReview))return fail(403);
    try{mode=deps.typedRuntimeMode?await deps.typedRuntimeMode():'typed_v1';}catch{mode='geblokkeerd';}
    if(mode!=='voorbereiding'&&mode!=='typed_v1')mode='geblokkeerd';
   }
   if(objectConfig&&mode==='geblokkeerd')return response(503,{ok:false,reason:'overgang'},mode);
   if(objectConfig&&mode==='typed_v1'){
    if(!deps.typedObjectConfigReview||!actor.sessionId)return fail(503);
    let cmd;try{cmd=typedConfigCommand.parse(await readBody(request));}catch{return fail(400);}
    const w=typedConfigWorkspace.parse(await deps.typedObjectConfigReview(actor.subject,actor.sessionId,cmd));return matchesTypedCommand(cmd,w)?response(200,w,mode):fail(503);
   }
   if(objectConfig){if(!deps.objectConfig)return fail(503);let cmd;try{cmd=objectConfigCommand.parse(await readBody(request));}catch{return fail(400);}const w=objectConfigWorkspace.parse(await deps.objectConfig(actor.subject,cmd));return matchesObjectConfig(cmd,w)?response(200,w):fail(503);}
   if(receiptPdf){let body:unknown;try{body=await readBody(request);}catch{return fail(400);}const registration=relationRegistrationProofDownload.safeParse(body);if(registration.success){if(!deps.registrationProof)return fail(503);return await deps.registrationProof(actor.subject,registration.data.relatieId,registration.data.bewijs);}if(!deps.receipts)return fail(503);let cmd;try{cmd=relationReceiptDownload.parse(body);}catch{return fail(400);}const rows=receiptRows.parse(await deps.receipts(actor.subject,cmd.relatieId,null,cmd.bewijs));if(rows.length!==1||rows[0].bewijs!==cmd.bewijs)return fail(404);return agreementPdfResponse(await renderAgreementReceipt(rows[0]),'akkoordbewijs-'+rows[0].bewijs+'.pdf');}
   if(documentPdf){if(!deps.documents)return fail(503);let cmd;try{cmd=z.object({key:z.string().regex(/^[a-z][a-z0-9_]{0,79}$/),releaseId:z.string().uuid()}).strict().parse(await readBody(request));}catch{return fail(400);}const h=documentHistorySchema.parse(await deps.documents(actor.subject,{actie:'historie',key:cmd.key}));const item=h.key===cmd.key?h.items.find(i=>i.releaseId===cmd.releaseId):undefined;if(!item)return fail(404);return agreementPdfResponse(await renderAgreementDocument(item),'overeenkomst-'+cmd.releaseId+'.pdf');}
   if(receipts){if(!deps.receipts)return fail(503);let cmd;try{cmd=relationReceiptCommand.parse(await readBody(request));}catch{return fail(400);}const page=paginateReceipts(await deps.receipts(actor.subject,cmd.relatieId,cmd.cursor));return response(200,{relatieId:cmd.relatieId,...(deps.registrationProof&&deps.registrationRefs?await addRegistrationProofRefs(page,id=>deps.registrationRefs!(actor.subject,cmd.relatieId,id)):page)});}
   if(documents){
    if(!deps.documents)return fail(503);
    let cmd:DocumentAdminCommand;try{cmd=documentAdminCommandSchema.parse(await readBody(request));}catch{return fail(400);}
    const scoped=cmd.actie==='vrijgeven'&&!!deps.pilotDocumentReview;
    if(deps.legalConceptOnly===true&&cmd.actie!=='historie'&&!scoped)return fail(403);
    if(scoped&&(!actor.sessionId||!uuid.test(actor.sessionId)||!(new URL(deps.origin).hostname.endsWith('.invalid')||(PILOT_DOCUMENT_REVIEW_APPROVED&&deps.typedRuntimeProduction===true&&deps.origin===brokerageTarget.crmOrigin))))return fail(403);
    const data=await (scoped?deps.pilotDocumentReview!(actor.subject,actor.sessionId!,cmd):deps.documents(actor.subject,cmd));
    if(cmd.actie==='historie'){const result=documentHistorySchema.parse(data);return result.key===cmd.key?response(200,result):fail(503);}
    const result=documentReleaseSchema.parse(data);return result.key===cmd.key&&result.snapshotId===cmd.snapshotId?response(200,result):fail(503);
   }
   if(templates){
    if(!deps.templates)return fail(503);
    let cmd:TemplateCommand;try{cmd=templateCommandSchema.parse(await readBody(request));}catch{return fail(400);}
    const scoped=(cmd.actie==='beoordeling_registreren'||cmd.actie==='goedkeuren')&&!!deps.pilotDocumentReview;
    if(deps.legalConceptOnly===true&&cmd.actie!=='lezen'&&cmd.actie!=='opslaan'&&!scoped)return fail(403);
    if(scoped&&(!actor.sessionId||!uuid.test(actor.sessionId)||!(new URL(deps.origin).hostname.endsWith('.invalid')||(PILOT_DOCUMENT_REVIEW_APPROVED&&deps.typedRuntimeProduction===true&&deps.origin===brokerageTarget.crmOrigin))))return fail(403);
    const parsed=templateWorkspaceSchema.parse(await (scoped?deps.pilotDocumentReview!(actor.subject,actor.sessionId!,cmd):deps.templates(actor.subject,cmd)));
    if(!matchesTemplateCommand(cmd,parsed))return fail(503);
    return response(200,parsed);
   }
   if(invite){
    if(!deps.invite||!deps.sellerOrigin||new URL(deps.sellerOrigin).origin!==deps.sellerOrigin||!deps.sellerOrigin.startsWith('https://'))return fail(503);
    let cmd:InviteRequest;try{cmd=inviteRequest.parse(await readBody(request));}catch{return fail(400);}
    const secret=cmd.actie==='uitnodigen'?newMandateToken():null;
    const result=inviteWorkspace.parse(await deps.invite(actor.subject,cmd,secret?await hashMandateToken(secret):null));
    if(result.objectId!==cmd.objectId||result.link)return fail(503);
    return response(200,{...result,link:secret?deps.sellerOrigin+'/#mandaat='+secret:null});
   }
   if(followup){
    if(!deps.followup)return fail(503);
    let cmd:FollowupRequest;try{cmd=followupRequest.parse(await readBody(request));}catch{return fail(400);}
    const p=followupPage.parse(await deps.followup(actor.subject,cmd));
    if(p.objectId!==cmd.objectId||p.relatieId!==cmd.relatieId||(cmd.relatieId&&p.items.some(i=>i.relatieId!==cmd.relatieId)))return fail(503);
    return response(200,p);
   }
   if(history){
    if(!deps.history)return fail(503);
    let cmd:HistoryRequest;try{cmd=historyRequest.parse(await readBody(request));}catch{return fail(400);}
    const data=await deps.history(actor.subject,cmd);
    const parsed=cmd.actie==='historie'?historyPage.parse(data):historyProof.parse(data);
    if(parsed.objectId!==cmd.objectId||parsed.relatieId!==cmd.relatieId)return fail(503);
    if(cmd.actie==='bewijs'&&(!('item' in parsed)||parsed.item.bewijs!==cmd.bewijs||(cmd.relatieId&&parsed.item.relatieId!==cmd.relatieId)))return fail(503);
    if('items' in parsed&&cmd.relatieId&&parsed.items.some(i=>i.relatieId!==cmd.relatieId))return fail(503);
    return response(200,parsed);
   }
   let cmd:PublicatieRequest;
   try{cmd=publicatieRequestSchema.parse(await readBody(request));}catch{return fail(400);}
   if('wijzigingen' in cmd&&(cmd.wijzigingen.niveau==='openbaar'||cmd.wijzigingen.teaser!==null))return fail(422);
   // Actor is derived exclusively from verified internal token; SQL verifies role.
   const sensitive=['lezen','publiceren','pauzeren','archiveren'].includes(cmd.actie);
   if(mode&&cmd.actie==='publiceren'&&(mode!=='typed_v1'||!cmd.expectedConfigRevision))return response(409,{ok:false,reason:'overgang'},mode);
   if(mode==='geblokkeerd'&&sensitive&&cmd.actie!=='lezen')return response(503,{ok:false,reason:'overgang'},mode);
   if(mode&&mode!=='voorbereiding'&&cmd.actie==='opslaan_geheel'&&cmd.voorwaarden!==undefined)return response(409,{ok:false,reason:'overgang'},mode);
   if(mode==='typed_v1'&&sensitive&&(!deps.typedPublication||!actor.sessionId))return fail(503);
   const result=publicatieWorkspaceSchema.parse(await (mode==='typed_v1'&&sensitive?deps.typedPublication!(actor.subject,actor.sessionId!,cmd):deps.execute(actor.subject,cmd)));
   if(result.objectId!==cmd.objectId||(result.concept&&result.concept.objectId!==cmd.objectId))return fail(503);
   return response(200,result,mode);
  }catch(e){
   const code=(e as {code?:string})?.code,message=(e as {message?:string})?.message;
   if(deps.typedObjectConfigReview&&new URL(request.url).pathname==='/api/internal/connect/objectvoorwaarden'&&typeof message==='string'){
    const reasons:Record<string,string>={role_not_current:'rol',role_confirmation_required:'rol',seller_choice_or_permission_required:'rol',mandate_review_required:'mandaat',explicit_mandate_binding_required:'mandaat',mandate_evidence_review_required:'mandaat',current_publication_only_mandate_required:'mandaat',current_bound_seller_permission_required:'mandaat',mandate_binding_required:'mandaat',buyer_fee_release_required:'documenten',verified_release_required:'documenten',release_superseded:'documenten',release_hash_mismatch:'documenten',typed_clause_release_mismatch:'documenten',fee_release_mismatch:'documenten',current_operator_profile_required:'bedrijfsprofiel',conflict_review_required:'conflict',conflicting_obligation:'conflict',seller_engagement_or_fee_required:'conflict',typed_sources_busy:'overgang'};
    if(Object.hasOwn(reasons,message))return response(409,{ok:false,reason:reasons[message]});
   }
   if(code==='42501')return fail(403);
   if(code==='40001'||code==='55000')return fail(409);
   if(message==='publication_revision_conflict'||message==='mandate_revision_conflict'||message==='active_mandate_exists'||message==='template_revision_conflict'||message==='template_review_conflict'||message==='document_release_conflict'||message==='activation_version_conflict'||message==='onboarding_review_conflict'||message==='onboarding_party_conflict'||message==='onboarding_reactivation_unavailable'||message==='evidence_review_required'||message==='onboarding_party_change_review_required'||code==='23505')return fail(409);
   if(message==='object_scope_denied')return fail(404);
   if(code==='P0001'||code==='23514'||code==='23503')return fail(422);
   return fail(503);
  }
 };
}
