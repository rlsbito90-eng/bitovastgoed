import {sellerLegalCommand,matchesSellerLegalResponse} from '../../../../portal/sellerLegalContract';
import type {PilotLegalDocuments} from '../../../../portal/pilotLegalContract';
import {intakeFileHeader,intakeFileSignature,intakeFileList,intakeFileReceipt,maxIntakeFileBytes} from '../../../../portal/sellerIntakeFileContract';
import {intakeCommand,intakeReceipt,ownIntakes} from '../../../../portal/sellerIntakeContract';
import {conversationCommand,conversationPage,conversationReceipt} from '../../../../portal/sellerConversationContract';
import {sellerDashboard} from '../../../../portal/sellerDashboardContract';
import type {VerifiedUser} from './identityVerifier';
import {maakV3StagingSessionCheck,V3_STAGING_ISSUER} from './v3StagingSession';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const issuerPattern=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Exact disposable rehearsal facade. Not imported by the production or staging composition.
export const SELLER_REVIEW_REQUEST_SQL='select seller_v3_review.request_access($1::text,$2::uuid,$3::text) as result';
export const SELLER_REVIEW_PHOTO_SQL='select mime,data from seller_v3_review.read_photo($1::text,$2::uuid,$3::text,$4::uuid,$5::uuid)';
export const SELLER_REVIEW_CONVERSATION_SQL='select seller_v3_review.seller_conversation($1::text,$2::uuid,$3::text,$4::uuid) as result';
export const SELLER_REVIEW_MESSAGE_SQL='select seller_v3_review.seller_message($1::text,$2::uuid,$3::text,$4::uuid,$5::uuid,$6::text) as result';
export const SELLER_REVIEW_INTAKE_LIST_SQL='select seller_v3_review.own_intakes($1::text,$2::uuid,$3::text) as result';
export const SELLER_REVIEW_INTAKE_SUBMIT_SQL='select seller_v3_review.submit_intake($1::text,$2::uuid,$3::text,$4::uuid,$5::text::jsonb) as result';
export const SELLER_REVIEW_FILES_SQL='select seller_v3_review.own_intake_files($1::text,$2::uuid,$3::text,$4::uuid) as result';
export const SELLER_REVIEW_UPLOAD_SQL='select seller_v3_review.upload_intake_file($1::text,$2::uuid,$3::text,$4::uuid,$5::uuid,$6::text,$7::text,$8::text,$9::bytea) as result';
export const SELLER_REVIEW_READ_SQL='select seller_v3_review.read_dashboard($1::text,$2::uuid,$3::text) as result';
type Db={query:(sql:string,values:readonly unknown[])=>Promise<{rows:readonly unknown[]}>};
type Lookup=(issuer:string,subject:string)=>Promise<{issuer:string;subject:string;emailVerified:boolean;email:string|null}|null>;
type Verify=(token:string)=>Promise<VerifiedUser|null>;
const response=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}});
async function messageBody(req:Request){if(!req.body||req.headers.get('Content-Type')?.split(';')[0]!=='application/json')throw Error('body');const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let size=0,s='';try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16384){await reader.cancel();throw Error('size')}s+=decoder.decode(value,{stream:true})}return JSON.parse(s+decoder.decode())}finally{reader.releaseLock()}}
async function readUpload(req:Request){if(!req.body)throw Error('body');const reader=req.body.getReader(),chunks:Uint8Array[]=[];let n=0;try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>maxIntakeFileBytes){await reader.cancel();throw Error('size')}chunks.push(value)}const bytes=new Uint8Array(n);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.byteLength}return bytes}finally{reader.releaseLock()}}
export const SELLER_LEGAL_SQL='select seller_v3_review.seller_legal_registration($1::text,$2::uuid,$3::text,$4::text::jsonb) as result';
type ReviewDeps={legalDocuments?:PilotLegalDocuments;enabled:boolean;origin:string;externalIssuer:string;internalIssuer:string;verify:Verify;lookup:Lookup;allowRequest:(req:Request)=>Promise<boolean>;db:Db};
export function maakSellerDashboardTransportReview(deps:ReviewDeps){
 return buildReview(deps,false);
}
/** Isolated synthetic staging only. Same issuer is permitted solely with the fixed-kind
 * session port; the original separate-issuer review contract remains unchanged.
 * This is not a registered route and does not enable the staging runtime. */
export function maakV3StagingSellerTransport(input:Omit<ReviewDeps,'externalIssuer'|'internalIssuer'>&{projectRef:string}){
 if(typeof window!=='undefined'||input.projectRef!=='omdxaxicsolspjzbsjfb')throw Error('Invalid isolated staging target');
 const check=maakV3StagingSessionCheck('seller',input.db);
 return buildReview({...input,externalIssuer:V3_STAGING_ISSUER,internalIssuer:V3_STAGING_ISSUER,verify:async token=>{
  const v=await input.verify(token);
  return v?.issuer===V3_STAGING_ISSUER&&v.sessionId&&await check(v.issuer,v.subject,v.sessionId)?v:null;
 }},true);
}
function buildReview(deps:ReviewDeps,stagingOnly:boolean){
 if(new URL(deps.origin).origin!==deps.origin||!deps.origin.startsWith('https://')||!issuerPattern.test(deps.externalIssuer)||!issuerPattern.test(deps.internalIssuer)||(deps.externalIssuer===deps.internalIssuer&&!(stagingOnly&&deps.externalIssuer===V3_STAGING_ISSUER&&deps.internalIssuer===V3_STAGING_ISSUER)))throw Error('Invalid review boundaries');
 const identity=async(token:string)=>{
  const v=await deps.verify(token);if(!v||v.issuer!==deps.externalIssuer||v.emailVerified!==true||!uuid.test(v.subject)||!v.sessionId||!uuid.test(v.sessionId))return null;
  const u=await deps.lookup(v.issuer,v.subject);if(!u||u.issuer!==v.issuer||u.subject!==v.subject||u.emailVerified!==true||!u.email||u.email!==u.email.trim().toLowerCase()||u.email.length>254||!emailPattern.test(u.email))return null;
  return {issuer:v.issuer,subject:v.subject,sessionId:v.sessionId,email:u.email};
 };
 return async(req:Request)=>{
  if(!deps.enabled)return response(503,{ok:false});
  try{
   const url=new URL(req.url),photo=url.pathname==='/api/verkoper/foto',conversation=url.pathname==='/api/verkoper/berichten',intake=url.pathname==='/api/verkoper/objectaanmelding',files=url.pathname==='/api/verkoper/objectaanmelding/bestanden';if(url.origin!==deps.origin||!['/api/verkoper/dashboard','/api/verkoper/toegang-aanvragen','/api/verkoper/foto','/api/verkoper/berichten','/api/verkoper/objectaanmelding','/api/verkoper/objectaanmelding/bestanden'].includes(url.pathname)||(!photo&&!files&&url.search))return response(404,{ok:false});
   const releaseId=url.searchParams.get('releaseId'),mediaId=url.searchParams.get('mediaId');
   if(photo&&(!releaseId||!mediaId||!uuid.test(releaseId)||!uuid.test(mediaId)||Array.from(url.searchParams.keys()).sort().join(',')!=='mediaId,releaseId'))return response(400,{ok:false});
   if(req.method!=='POST')return response(405,{ok:false});
   if(req.headers.get('Origin')!==deps.origin)return response(403,{ok:false});
   const legal=url.pathname==='/api/verkoper/toegang-aanvragen'&&req.body!==null&&!!deps.legalDocuments;
   if(!conversation&&!intake&&!files&&!legal&&req.body!==null)return response(400,{ok:false});
   const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];
   if(!token||token.length>8192)return response(401,{ok:false});
   if(!await deps.allowRequest(req))return response(429,{ok:false});
   const before=await identity(token);if(!before)return response(401,{ok:false});
   if(legal){
    let cmd;try{cmd=sellerLegalCommand.parse(await messageBody(req));}catch{return response(400,{ok:false});}
    const check=await identity(token);if(!check||check.subject!==before.subject||check.sessionId!==before.sessionId||check.email!==before.email)return response(403,{ok:false});
    const {rows}=await deps.db.query(SELLER_LEGAL_SQL,[before.issuer,before.subject,before.email,JSON.stringify(cmd)]);
    const row=rows[0];if(rows.length!==1||!row||typeof row!=='object'||!('result' in row))return response(503,{ok:false});
    const after=await identity(token);if(!after||after.subject!==before.subject||after.sessionId!==before.sessionId||after.email!==before.email)return response(403,{ok:false});
    return response(200,matchesSellerLegalResponse(row.result,cmd,deps.legalDocuments!));
   }
   if(files){
    const iid=url.searchParams.get('intakeId');if(!iid||!uuid.test(iid)||Array.from(url.searchParams.keys()).join(',')!=='intakeId')return response(400,{ok:false});
    const args=[before.issuer,before.subject,before.email,iid];let statement=SELLER_REVIEW_FILES_SQL,values:readonly unknown[]=args;
    if(req.body!==null){
     let meta,bytes;try{meta=intakeFileHeader.parse({intakeId:iid,requestId:req.headers.get('X-Upload-Request'),naam:decodeURIComponent(req.headers.get('X-Upload-Name')??''),categorie:req.headers.get('X-Upload-Category'),mime:req.headers.get('Content-Type')});bytes=await readUpload(req);if(!intakeFileSignature(meta.mime,bytes))throw Error('signature')}catch{return response(400,{ok:false})}
     const check=await identity(token);if(!check||check.subject!==before.subject||check.sessionId!==before.sessionId||check.email!==before.email)return response(403,{ok:false});
     statement=SELLER_REVIEW_UPLOAD_SQL;values=[...args,meta.requestId,meta.naam,meta.categorie,meta.mime,bytes];
    }else if(req.headers.has('X-Upload-Request')||req.headers.has('X-Upload-Name')||req.headers.has('X-Upload-Category'))return response(400,{ok:false});
    const {rows}=await deps.db.query(statement,values);const row=rows[0];if(rows.length!==1||!row||typeof row!=='object'||!('result' in row))return response(503,{ok:false});
    const after=await identity(token);if(!after||after.subject!==before.subject||after.sessionId!==before.sessionId||after.email!==before.email)return response(403,{ok:false});
    return response(200,statement===SELLER_REVIEW_FILES_SQL?intakeFileList.parse(row.result):intakeFileReceipt.parse({ok:true,id:row.result}));
   }
   if(intake){let cmd;try{cmd=intakeCommand.parse(await messageBody(req))}catch{return response(400,{ok:false})}const check=await identity(token);if(!check||check.subject!==before.subject||check.sessionId!==before.sessionId||check.email!==before.email)return response(403,{ok:false});const args=[before.issuer,before.subject,before.email];const {rows}=await deps.db.query(cmd.actie==='lezen'?SELLER_REVIEW_INTAKE_LIST_SQL:SELLER_REVIEW_INTAKE_SUBMIT_SQL,cmd.actie==='lezen'?args:[...args,cmd.requestId,JSON.stringify(cmd.gegevens)]);const row=rows[0];if(rows.length!==1||!row||typeof row!=='object'||!('result' in row))return response(503,{ok:false});const after=await identity(token);if(!after||after.subject!==before.subject||after.sessionId!==before.sessionId||after.email!==before.email)return response(403,{ok:false});return response(200,cmd.actie==='lezen'?ownIntakes.parse(row.result):intakeReceipt.parse({ok:true,id:row.result}));}
   if(conversation){let cmd;try{cmd=conversationCommand.parse(await messageBody(req))}catch{return response(400,{ok:false})}const check=await identity(token);if(!check||check.subject!==before.subject||check.sessionId!==before.sessionId||check.email!==before.email)return response(403,{ok:false});const args=[before.issuer,before.subject,before.email,cmd.releaseId];const {rows}=await deps.db.query(cmd.actie==='lezen'?SELLER_REVIEW_CONVERSATION_SQL:SELLER_REVIEW_MESSAGE_SQL,cmd.actie==='lezen'?args:[...args,cmd.requestId,cmd.tekst]);const row=rows[0];if(rows.length!==1||!row||typeof row!=='object'||!('result' in row))return response(503,{ok:false});const after=await identity(token);if(!after||after.subject!==before.subject||after.sessionId!==before.sessionId||after.email!==before.email)return response(403,{ok:false});return response(200,cmd.actie==='lezen'?conversationPage.parse(row.result):conversationReceipt.parse({ok:true,id:row.result}));}
   if(photo){
    const {rows}=await deps.db.query(SELLER_REVIEW_PHOTO_SQL,[before.issuer,before.subject,before.email,releaseId,mediaId]);
    if(rows.length!==1)return response(404,{ok:false});
    const row=rows[0] as {mime?:unknown;data?:unknown},mime=row.mime,data=row.data;
    if(typeof mime!=='string'||!['image/jpeg','image/png','image/webp'].includes(mime)||!(data instanceof Uint8Array)||data.length<12||data.length>20*1024*1024)return response(404,{ok:false});
    const valid=mime==='image/png'?data[0]===137&&data[1]===80&&data[2]===78&&data[3]===71:mime==='image/jpeg'?data[0]===255&&data[1]===216&&data[2]===255:String.fromCharCode(...data.slice(0,4))==='RIFF'&&String.fromCharCode(...data.slice(8,12))==='WEBP';
    if(!valid)return response(404,{ok:false});
    const after=await identity(token);if(!after||after.issuer!==before.issuer||after.subject!==before.subject||after.sessionId!==before.sessionId||after.email!==before.email)return response(403,{ok:false});
    const copy=new Uint8Array(data.length);copy.set(data);
    return new Response(copy,{headers:{'Content-Type':mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'}});
   }
   const requesting=url.pathname==='/api/verkoper/toegang-aanvragen';
   if(requesting){const check=await identity(token);if(!check||check.subject!==before.subject||check.sessionId!==before.sessionId||check.email!==before.email)return response(403,{ok:false});}
   const {rows}=await deps.db.query(requesting?SELLER_REVIEW_REQUEST_SQL:SELLER_REVIEW_READ_SQL,[before.issuer,before.subject,before.email]);
   if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('result' in rows[0]))return response(503,{ok:false});
   if(requesting)return rows[0].result===true?response(200,{ok:true}):response(503,{ok:false});
   if(rows[0].result===null)return response(403,{ok:false});
   const result=sellerDashboard.parse(rows[0].result);
   const after=await identity(token);if(!after||after.issuer!==before.issuer||after.subject!==before.subject||after.sessionId!==before.sessionId||after.email!==before.email)return response(403,{ok:false});
   return response(200,result);
  }catch(e){return response((e as {code?:string})?.code==='42501'?403:503,{ok:false})}
 };
}
