import {preferenceCommand,preferenceState,PREFERENCE_PATH} from '../../../../portal/preferenceContract';
import type {VerifiedPortalIdentity} from '../accountToegang';
import type {InboxIdentity} from './accountInboxService';
import {normalizedEmail} from './crmPartyMatch';
export const PREFERENCE_SQL='select bito_portal_private.runtime_offer_email_preferences($1::text,$2::text,$3::text,$4::text::jsonb) as result';
export type PreferenceDb={query:(sql:string,values:readonly string[])=>Promise<{rows:readonly unknown[]}>};
type Deps={origin:string;externalIssuer:string;verify:(token:string)=>Promise<VerifiedPortalIdentity|null>;lookup:(issuer:string,subject:string)=>Promise<InboxIdentity|null>;allowRequest:(r:Request)=>Promise<boolean>;db:PreferenceDb};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
async function read(r:Request){
 if(r.headers.get('Content-Type')?.split(';')[0]?.trim()!=='application/json'||!r.body)throw Error('body');
 const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let length=0,text='';
 try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>1024){await reader.cancel();throw Error('size');}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}finally{reader.releaseLock();}
}
export function maakPreferenceHttp(deps:Deps){
 if(new URL(deps.origin).origin!==deps.origin||!deps.origin.startsWith('https://')||typeof deps.db?.query!=='function')throw Error('Invalid preferences configuration');
 return async(r:Request)=>{
  const fail=(status:number)=>json(status,{ok:false});
  try{
   const url=new URL(r.url);if(url.origin!==deps.origin||url.pathname!==PREFERENCE_PATH||url.search)return fail(404);
   if(r.method!=='POST')return fail(405);
   if(r.headers.get('Origin')!==deps.origin)return fail(403);
   const token=(r.headers.get('Authorization')??'').match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i)?.[1];if(!token)return fail(401);
   if(await deps.allowRequest(r)!==true)return fail(429);
   const identity=await deps.verify(token);if(!identity||identity.issuer!==deps.externalIssuer||identity.emailVerified!==true||!identity.subject||identity.subject.length>255)return fail(401);
   let cmd;try{cmd=preferenceCommand.parse(await read(r));}catch{return fail(400);}
   const current=await deps.lookup(identity.issuer,identity.subject);
   const email=current?.issuer===identity.issuer&&current.subject===identity.subject&&current.emailVerified===true?normalizedEmail(current.email):null;
   if(!email)return fail(403);
   const {rows}=await deps.db.query(PREFERENCE_SQL,[identity.issuer,identity.subject,email,JSON.stringify(cmd)]);
   if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('result' in rows[0]))return fail(503);
   const state=preferenceState.parse(rows[0].result);
   if(cmd.actie==='opslaan'&&(state.accountRevision!==cmd.accountRevision||state.version!==cmd.version+1||state.nieuwAanbod!==cmd.nieuwAanbod||state.weekoverzicht!==cmd.weekoverzicht))return fail(503);
   return json(200,state);
  }catch(e){const error=e as {code?:string;message?:string};return fail(error.code==='42501'?403:error.message==='preferences_revision_conflict'?409:503);}
 };
}
