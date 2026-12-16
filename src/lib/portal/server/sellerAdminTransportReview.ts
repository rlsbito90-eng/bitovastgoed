import {dashboardSummary,dashboardDrillPage,validDashboardDrillKey} from '../connectDashboardSummary';
import {sellerAdminCommand,sellerAdminState,sellerAdminResult,sellerSourceDirectory,sellerInbox} from '../sellerAdminReviewContract';
import {intakeFileList} from '../../../../portal/sellerIntakeFileContract';
import {adminIntakes,intakeSummary} from '../../../../portal/sellerIntakeContract';
import {conversationPage} from '../../../../portal/sellerConversationContract';
import {hasConditionTexts} from '../../../../portal/sellerConditionPresentation';
import type {VerifiedUser} from './identityVerifier';
import {maakV3StagingSessionCheck,V3_STAGING_ISSUER} from './v3StagingSession';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const issuer=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
export const SELLER_ADMIN_REVIEW_SQL={
 dashboardDrill:'select seller_v3_review.connect_dashboard_drilldown($1::uuid,$2::uuid,$3::text,$4::text) as result',
 dashboard:'select seller_v3_review.connect_dashboard_summary($1::uuid,$2::uuid) as result',
 list:'select seller_v3_review.admin_state($1::uuid) as result',
 sources:'select seller_v3_review.source_directory($1::uuid) as result',
 approve:'select seller_v3_review.approve_application($1::uuid,$2::text,$3::uuid,$4::uuid,$5::uuid,$6::text) as result',
 release:'select seller_v3_review.release_source($1::uuid,$2::uuid,$3::uuid,$4::integer,$5::text::jsonb) as result',
 assignNotification:'select seller_v3_review.assign_notification($1::uuid,$2::uuid,$3::uuid,$4::boolean) as result',
 intakeSummary:'select seller_v3_review.intake_summary($1::uuid) as result',
 intakeNewRelation:'select seller_v3_review.process_intake_new_relation($1::uuid,$2::uuid,$3::uuid,$4::text,$5::uuid) as result',
 intakeTransfer:'select seller_v3_review.queue_intake_transfer($1::uuid,$2::uuid,$3::uuid) as result',
 intakeFiles:'select seller_v3_review.admin_intake_files($1::uuid,$2::uuid) as result',
 intakeList:'select seller_v3_review.admin_intakes($1::uuid) as result',
 intakeProcess:'select seller_v3_review.process_intake($1::uuid,$2::uuid,$3::uuid,$4::text,$5::uuid,$6::uuid,$7::uuid) as result',
 intakeReject:'select seller_v3_review.reject_intake($1::uuid,$2::uuid) as result',
 inbox:'select seller_v3_review.admin_inbox($1::uuid,$2::boolean) as result',
 conversationRead:'select seller_v3_review.admin_conversation($1::uuid,$2::uuid,$3::uuid) as result',
 conversationReply:'select seller_v3_review.admin_reply($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text) as result',
 updateShare:'select seller_v3_review.share_update($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text) as result',
 updateWithdraw:'select seller_v3_review.withdraw_update($1::uuid,$2::uuid,$3::uuid,$4::uuid) as result',
 withdraw:'select seller_v3_review.withdraw($1::uuid,$2::uuid,$3::uuid) as result',
 close:'select seller_v3_review.close_account($1::uuid,$2::uuid,$3::integer,$4::text) as result'
} as const;
type Db={query:(sql:string,values:readonly unknown[])=>Promise<{rows:readonly unknown[]}>};
type Lookup=(issuer:string,subject:string)=>Promise<{issuer:string;subject:string;emailVerified:boolean;email:string|null}|null>;
const respond=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
async function body(req:Request){if(!req.body||req.headers.get('Content-Type')?.split(';')[0]!=='application/json')throw Error('body');const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let size=0,s='';try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();throw Error('size')}s+=decoder.decode(value,{stream:true})}return JSON.parse(s+decoder.decode())}finally{reader.releaseLock()}}
/** Disconnected candidate, not an installed API route. Actor is derived exclusively from verified live CRM session.
 * Approval uses current provider identity, not browser e-mail or role metadata. DB independently checks admin role. */
type ReviewDeps={enabled:boolean;origin:string;internalIssuer:string;externalIssuer:string;verify:(token:string)=>Promise<VerifiedUser|null>;lookup:Lookup;allowRequest:(r:Request)=>Promise<boolean>;isAdmin:(actor:string)=>Promise<boolean>;db:Db};
export function maakSellerAdminTransportReview(d:ReviewDeps){
 return buildReview(d,false);
}
/** Isolated synthetic staging only. Same issuer is permitted solely with the fixed-kind
 * session port; the original separate-issuer review contract remains unchanged.
 * This is not a registered route and does not enable the staging runtime. */
export function maakV3StagingAdminTransport(input:Omit<ReviewDeps,'externalIssuer'|'internalIssuer'>&{projectRef:string}){
 if(typeof window!=='undefined'||input.projectRef!=='omdxaxicsolspjzbsjfb')throw Error('Invalid isolated staging target');
 const check=maakV3StagingSessionCheck('admin',input.db);
 return buildReview({...input,externalIssuer:V3_STAGING_ISSUER,internalIssuer:V3_STAGING_ISSUER,verify:async token=>{
  const v=await input.verify(token);
  return v?.issuer===V3_STAGING_ISSUER&&v.sessionId&&await check(v.issuer,v.subject,v.sessionId)?v:null;
 }},true);
}
function buildReview(d:ReviewDeps,stagingOnly:boolean){
 if(new URL(d.origin).origin!==d.origin||!d.origin.startsWith('https://')||!issuer.test(d.internalIssuer)||!issuer.test(d.externalIssuer)||(d.internalIssuer===d.externalIssuer&&!(stagingOnly&&d.externalIssuer===V3_STAGING_ISSUER&&d.internalIssuer===V3_STAGING_ISSUER)))throw Error('Invalid isolated configuration');
 const actor=async(t:string)=>{const a=await d.verify(t);return a&&a.issuer===d.internalIssuer&&a.emailVerified===true&&uuid.test(a.subject)&&a.sessionId&&uuid.test(a.sessionId)&&await d.isAdmin(a.subject)?a:null};
 return async(r:Request)=>{
  if(!d.enabled)return respond(503,{ok:false});
  try{
   const u=new URL(r.url);if(u.origin!==d.origin||u.pathname!=='/api/internal/connect/verkopers-review'||u.search)return respond(404,{ok:false});
   if(r.method!=='POST')return respond(405,{ok:false});
   if(r.headers.get('Origin')!==d.origin)return respond(403,{ok:false});
   const t=r.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];if(!t||t.length>8192)return respond(401,{ok:false});
   if(!await d.allowRequest(r))return respond(429,{ok:false});
   const a=await actor(t);if(!a)return respond(403,{ok:false});
   let cmd;try{cmd=sellerAdminCommand.parse(await body(r))}catch{return respond(400,{ok:false})}
   let sql:string,values:readonly unknown[];
   switch(cmd.actie){
    case 'dashboard_selectie':if(cmd.cursor!==null&&!validDashboardDrillKey(cmd.metric,cmd.cursor))return respond(400,{ok:false});sql=SELLER_ADMIN_REVIEW_SQL.dashboardDrill;values=[a.subject,a.sessionId,cmd.metric,cmd.cursor];break;
    case 'dashboard_telling':sql=SELLER_ADMIN_REVIEW_SQL.dashboard;values=[a.subject,a.sessionId];break;
    case 'lezen':sql=SELLER_ADMIN_REVIEW_SQL.list;values=[a.subject];break;
    case 'bronnen':sql=SELLER_ADMIN_REVIEW_SQL.sources;values=[a.subject];break;
    case 'goedkeuren':{const v=await d.lookup(d.externalIssuer,cmd.subject);if(!v||v.issuer!==d.externalIssuer||v.subject!==cmd.subject||v.emailVerified!==true||!v.email||v.email!==v.email.trim().toLowerCase()||v.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email))return respond(403,{ok:false});sql=SELLER_ADMIN_REVIEW_SQL.approve;values=[a.subject,v.issuer,v.subject,cmd.relatieId,cmd.contactId,v.email];break;}
    case 'vrijgeven':if(hasConditionTexts(cmd.projectie)&&cmd.toelichtingenDelen!==true)return respond(400,{ok:false});sql=SELLER_ADMIN_REVIEW_SQL.release;values=[a.subject,cmd.accountId,cmd.objectId,cmd.expectedRevision,JSON.stringify(cmd.projectie)];break;
    case 'melding_toewijzen':sql=SELLER_ADMIN_REVIEW_SQL.assignNotification;values=[a.subject,cmd.accountId,cmd.releaseId,cmd.aanMij];break;
    case 'aanmelding_bestand_overnemen':sql=SELLER_ADMIN_REVIEW_SQL.intakeTransfer;values=[a.subject,cmd.intakeId,cmd.fileId];break;
    case 'aanmelding_bestanden':sql=SELLER_ADMIN_REVIEW_SQL.intakeFiles;values=[a.subject,cmd.intakeId];break;
    case 'aanmeldingen':sql=SELLER_ADMIN_REVIEW_SQL.intakeList;values=[a.subject];break;
    case 'aanmeldingen_telling':sql=SELLER_ADMIN_REVIEW_SQL.intakeSummary;values=[a.subject];break;
    case 'aanmelding_nieuwe_relatie':{const v=await d.lookup(d.externalIssuer,cmd.subject);if(!v||v.issuer!==d.externalIssuer||v.subject!==cmd.subject||v.emailVerified!==true||!v.email||v.email!==v.email.trim().toLowerCase()||v.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email))return respond(403,{ok:false});sql=SELLER_ADMIN_REVIEW_SQL.intakeNewRelation;values=[a.subject,cmd.intakeId,cmd.subject,v.email,cmd.objectId];break;}
    case 'aanmelding_verwerken':{const v=await d.lookup(d.externalIssuer,cmd.subject);if(!v||v.issuer!==d.externalIssuer||v.subject!==cmd.subject||v.emailVerified!==true||!v.email||v.email!==v.email.trim().toLowerCase()||v.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email))return respond(403,{ok:false});sql=SELLER_ADMIN_REVIEW_SQL.intakeProcess;values=[a.subject,cmd.intakeId,cmd.subject,v.email,cmd.relatieId,cmd.contactId,cmd.objectId];break;}
    case 'aanmelding_afwijzen':sql=SELLER_ADMIN_REVIEW_SQL.intakeReject;values=[a.subject,cmd.intakeId];break;
    case 'inbox':sql=SELLER_ADMIN_REVIEW_SQL.inbox;values=[a.subject,cmd.alleenReactieNodig];break;
    case 'gesprek_lezen':sql=SELLER_ADMIN_REVIEW_SQL.conversationRead;values=[a.subject,cmd.accountId,cmd.releaseId];break;
    case 'bericht_beantwoorden':sql=SELLER_ADMIN_REVIEW_SQL.conversationReply;values=[a.subject,cmd.accountId,cmd.releaseId,cmd.requestId,cmd.tekst];break;
    case 'update_delen':sql=SELLER_ADMIN_REVIEW_SQL.updateShare;values=[a.subject,cmd.accountId,cmd.releaseId,cmd.titel,cmd.tekst];break;
    case 'update_intrekken':sql=SELLER_ADMIN_REVIEW_SQL.updateWithdraw;values=[a.subject,cmd.accountId,cmd.releaseId,cmd.updateId];break;
    case 'intrekken':sql=SELLER_ADMIN_REVIEW_SQL.withdraw;values=[a.subject,cmd.accountId,cmd.releaseId];break;
    default:sql=SELLER_ADMIN_REVIEW_SQL.close;values=[a.subject,cmd.accountId,cmd.expectedRevision,cmd.actie==='opschorten'?'suspended':'revoked'];
   }
   const current=await actor(t);if(!current||current.subject!==a.subject||current.sessionId!==a.sessionId)return respond(403,{ok:false});
   const {rows}=await d.db.query(sql,values);
   if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('result' in rows[0]))return respond(503,{ok:false});
   const result=rows[0].result;
   if(cmd.actie==='dashboard_selectie'){const data=dashboardDrillPage.parse(result);if(data.metric!==cmd.metric||data.items.some(r=>cmd.cursor!==null&&r.key<=cmd.cursor))return respond(503,{ok:false});const after=await actor(t);if(!after||after.subject!==a.subject||after.sessionId!==a.sessionId)return respond(403,{ok:false});return respond(200,data);}
   if(cmd.actie==='dashboard_telling'){const data=dashboardSummary.parse(result);const after=await actor(t);if(!after||after.subject!==a.subject||after.sessionId!==a.sessionId)return respond(403,{ok:false});return respond(200,data);}
   if(cmd.actie==='aanmelding_bestanden'){const data=intakeFileList.parse(result);const after=await actor(t);if(!after||after.subject!==a.subject||after.sessionId!==a.sessionId)return respond(403,{ok:false});return respond(200,data);}
   if(cmd.actie==='aanmeldingen'||cmd.actie==='aanmeldingen_telling'){const data=cmd.actie==='aanmeldingen'?adminIntakes.parse(result):intakeSummary.parse(result);const after=await actor(t);if(!after||after.subject!==a.subject||after.sessionId!==a.sessionId)return respond(403,{ok:false});return respond(200,data);}
   if(cmd.actie==='gesprek_lezen'||cmd.actie==='inbox'){const data=cmd.actie==='inbox'?sellerInbox.parse(result):conversationPage.parse(result);if(cmd.actie==='inbox'&&cmd.alleenReactieNodig&&sellerInbox.parse(data).items.some(i=>!i.reactieNodig))return respond(503,{ok:false});const after=await actor(t);if(!after||after.subject!==a.subject||after.sessionId!==a.sessionId)return respond(403,{ok:false});return respond(200,data);}
   if(cmd.actie==='lezen'||cmd.actie==='bronnen'){
    const data=cmd.actie==='lezen'?sellerAdminState.parse(result):await (async()=>{
     const sources=sellerSourceDirectory.parse(result);
     // Re-check the current external provider before showing a pending applicant.
     const applicants=[] as typeof sources.applicants;
     for(const candidate of sources.applicants){const v=await d.lookup(d.externalIssuer,candidate.id);if(v?.issuer===d.externalIssuer&&v.subject===candidate.id&&v.emailVerified===true&&v.email===candidate.label)applicants.push(candidate);}
     return {...sources,applicants};
    })();
    const after=await actor(t);if(!after||after.subject!==a.subject||after.sessionId!==a.sessionId)return respond(403,{ok:false});return respond(200,data);
   }
   if(cmd.actie==='goedkeuren'||cmd.actie==='vrijgeven'||cmd.actie==='update_delen'||cmd.actie==='bericht_beantwoorden'||cmd.actie==='aanmelding_verwerken'||cmd.actie==='aanmelding_nieuwe_relatie')return typeof result==='string'&&uuid.test(result)?respond(200,sellerAdminResult.parse({ok:true,id:result})):respond(503,{ok:false});
   return result===true?respond(200,{ok:true}):respond(503,{ok:false});
  }catch(e){const code=(e as {code?:string}).code;return respond(code==='42501'?403:code==='23505'||['source_preview_conflict','application_conflict'].includes((e as {message?:string}).message??'')?409:503,{ok:false})}
 };
}
