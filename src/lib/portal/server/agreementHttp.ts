import {agreementRequest,lockedPage,termsResponse,acceptanceResponse,interestResponse,viewingResponse,type AgreementRequest} from '../../../../portal/agreementContract';
import {activityPage} from '../../../../portal/activityContract';
import {bidResponse} from '../../../../portal/bidContract';
import type {VerifiedPortalIdentity} from '../accountToegang';
import type {VersionedOfferDb} from './versionedOfferHttp';
import type {InboxIdentity} from './accountInboxService';
import {normalizedEmail} from './crmPartyMatch';
type Deps={origin:string;externalIssuer:string;internalIssuer:string;verify:(token:string)=>Promise<VerifiedPortalIdentity|null>;allowRequest:(r:Request)=>Promise<boolean>;execute:(identity:VerifiedPortalIdentity,cmd:AgreementRequest)=>Promise<unknown>};
export const V1_ACTION_SQL='select bito_portal_private.runtime_v1_action($1::text,$2::text,$3::text,$4::text::jsonb) as result';
/** Strict V1 transport; never sends old consent commands to the database. */
export function maakVersionedActionExecutor(db:VersionedOfferDb,externalIssuer:string,lookup:(issuer:string,subject:string)=>Promise<InboxIdentity|null>):Deps['execute']{
 return async(identity,cmd)=>{
  if(identity.issuer!==externalIssuer||identity.emailVerified!==true||!identity.subject||identity.subject.length>255)throw Error('terms_not_available');
  const parsed=agreementRequest.parse(cmd);
  if(parsed.actie==='voorwaarden'||parsed.actie==='bevestigen')throw Error('terms_not_available');
  const current=await lookup(identity.issuer,identity.subject);
  const email=current?.issuer===identity.issuer&&current.subject===identity.subject&&current.emailVerified===true?normalizedEmail(current.email):null;
  if(!email)throw Error('terms_not_available');
  const {rows}=await db.query(V1_ACTION_SQL,[identity.issuer,identity.subject,email,JSON.stringify(parsed)]);
  const row=rows[0];
  if(rows.length!==1||!row||typeof row!=='object'||!('result' in row)||!row.result||typeof row.result!=='object')throw Error('Invalid V1 action response');
  return row.result;
 };
}
const issuer=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
const fail=(status:number)=>json(status,{ok:false});
async function body(r:Request){
 if(r.headers.get('Content-Type')?.split(';')[0]?.trim()!=='application/json'||!r.body)throw Error('body');
 const reader=r.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>8192){await reader.cancel();throw Error('size');}s+=decoder.decode(value,{stream:true});}return JSON.parse(s+decoder.decode());}finally{reader.releaseLock();}
}
export function maakAgreementHttp(deps:Deps){
 if(!issuer.test(deps.externalIssuer)||!issuer.test(deps.internalIssuer)||deps.externalIssuer===deps.internalIssuer||new URL(deps.origin).origin!==deps.origin||!deps.origin.startsWith('https://'))throw Error('Invalid configuration');
 return async(r:Request)=>{
  try{
   const u=new URL(r.url);if(u.origin!==deps.origin||u.pathname!=='/api/portal/voorwaarden'||u.search)return fail(404);
   if(r.method!=='POST')return fail(405);
   if(r.headers.get('Origin')!==deps.origin)return fail(403);
   const token=(r.headers.get('Authorization')??'').match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i)?.[1];if(!token)return fail(401);
   if(!await deps.allowRequest(r))return fail(429);
   const identity=await deps.verify(token);if(!identity||identity.issuer!==deps.externalIssuer||identity.emailVerified!==true||!identity.subject)return fail(401);
   let cmd:AgreementRequest;try{cmd=agreementRequest.parse(await body(r));}catch{return fail(400);}
   const data=await deps.execute(identity,cmd);
   if(cmd.actie==='activiteiten'){const p=activityPage.parse(data);if(cmd.type&&p.items.some(i=>i.type!==cmd.type))return fail(503);return json(200,p);}
   if(cmd.actie==='afgeschermd')return json(200,lockedPage.parse(data));
   if(cmd.actie==='interesse'||cmd.actie==='interesse_status'){const parsed=interestResponse.parse(data);if(parsed.id!==cmd.id||parsed.revision!==cmd.revision||(cmd.actie==='interesse'&&!parsed.bewijs))return fail(503);return json(200,parsed);}
   if(cmd.actie==='bezichtiging'||cmd.actie==='bezichtiging_status'){const parsed=viewingResponse.parse(data);if(parsed.id!==cmd.id||parsed.revision!==cmd.revision||(parsed.status==='fee_verplicht'&&parsed.bewijs)||(cmd.actie==='bezichtiging'&&parsed.status==='toegestaan'&&!parsed.bewijs))return fail(503);return json(200,parsed);}
   if(cmd.actie==='bod'||cmd.actie==='bod_status'){const parsed=bidResponse.parse(data);if(parsed.id!==cmd.id||parsed.revision!==cmd.revision||(cmd.actie==='bod'&&parsed.status==='toegestaan'&&!parsed.bewijs)||(cmd.actie==='bod_status'&&parsed.bewijs))return fail(503);return json(200,parsed);}
   const parsed=cmd.actie==='voorwaarden'?termsResponse.parse(data):acceptanceResponse.parse(data);
   if(parsed.id!==cmd.id||parsed.revision!==cmd.revision||parsed.kind!==cmd.kind)return fail(503);
   if(cmd.actie==='bevestigen'&&(!('hash' in parsed)||parsed.hash!==cmd.hash))return fail(503);
   return json(200,parsed);
  }catch(e){if(['terms_not_available','authority_required','interest_not_available','invalid_viewing_moments','bid_not_available','invalid_bid','bid_request_conflict','activity_not_available'].includes((e as {message?:string})?.message??''))return fail(409);return fail(503);}
 };
}
