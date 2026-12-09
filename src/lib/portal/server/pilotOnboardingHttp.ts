import {pilotOnboardingCommand,pilotOnboardingResponse,matchesPilotOnboarding,type PilotLegalDocuments} from '../../../../portal/pilotLegalContract';
import type {VerifiedPortalIdentity} from '../accountToegang';
import type {InboxIdentity} from './accountInboxService';
import {normalizedEmail} from './crmPartyMatch';
import type {FreshTermsDb} from './freshTermsPorts';
export const PILOT_ONBOARDING_SQL='select bito_portal_private.runtime_pilot_onboarding($1::text,$2::text,$3::text::jsonb) as result';
type Deps={origin:string;externalIssuer:string;documents:PilotLegalDocuments;verify:(token:string)=>Promise<VerifiedPortalIdentity|null>;allowRequest:(r:Request)=>Promise<boolean>;lookup:(issuer:string,subject:string)=>Promise<InboxIdentity|null>;db:FreshTermsDb};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
const deny=(status:number)=>json(status,{ok:false});
async function body(r:Request){
 if(r.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()!=='application/json'||!r.body)throw Error('body');
 const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>8192){await reader.cancel();throw Error('body');}s+=decoder.decode(value,{stream:true});}return JSON.parse(s+decoder.decode());}finally{reader.releaseLock();}
}
export function maakPilotOnboardingHttp(deps:Deps){
 return async(r:Request)=>{
  try{
   const u=new URL(r.url);if(u.origin!==deps.origin||u.pathname!=='/api/portal/akkoorden/registratie'||u.search)return deny(404);
   if(r.method!=='POST')return deny(405);if(r.headers.get('Origin')!==deps.origin)return deny(403);
   const token=r.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i)?.[1];if(!token)return deny(401);
   if(!await deps.allowRequest(r))return deny(429);
   const i=await deps.verify(token);if(!i||i.issuer!==deps.externalIssuer||!i.emailVerified||!i.subject)return deny(401);
   let raw:unknown;try{raw=await body(r);}catch{return deny(400);}
   const parsed=pilotOnboardingCommand.safeParse(raw);if(!parsed.success)return deny(400);
   const c=parsed.data;
   if(c.actie==='bevestigen'){
    const d=deps.documents;
    if(c.legal.terms.releaseId!==d.terms.releaseId||c.legal.terms.hash!==d.terms.hash||c.legal.privacy.releaseId!==d.privacy.releaseId||c.legal.privacy.hash!==d.privacy.hash)return deny(409);
   }
   const current=await deps.lookup(i.issuer,i.subject);
   if(!current||current.issuer!==i.issuer||current.subject!==i.subject||!current.emailVerified||!normalizedEmail(current.email))return deny(401);
   const result=await deps.db.query(PILOT_ONBOARDING_SQL,[i.issuer,i.subject,JSON.stringify(c)]);
   if(result.rows.length!==1)return deny(503);
   const row=result.rows[0];if(!row||typeof row!=='object'||!('result' in row))return deny(503);
   const v=pilotOnboardingResponse.parse(row.result);
   return matchesPilotOnboarding(c,v,deps.documents)?json(200,v):deny(503);
  }catch(e){const error=e as {code?:string;message?:string};return deny(error.code==='42501'?404:['terms_revision_conflict','terms_not_available','onboarding_party_conflict'].includes(error.message??'')?409:503);}
 };
}
