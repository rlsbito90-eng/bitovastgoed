import {contactControlCommand,contactControlState,contactControlResult} from '../contactControlClient';
import type {VerifiedPortalIdentity} from '../accountToegang';
export const CONTACT_READ_SQL='select bito_portal_private.runtime_contact_control_read($1::uuid,$2::uuid,$3::uuid) as result';
export const CONTACT_CHANGE_SQL='select bito_portal_private.runtime_contact_control($1::uuid,$2::uuid,$3::uuid,$4::integer,$5::boolean,$6::text) as result';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export interface ContactControlDb{query(sql:string,values:readonly (string|number|boolean)[]):Promise<{rows:readonly unknown[]}>;}
type Deps={origin:string;internalIssuer:string;externalIssuer:string;verify:(token:string)=>Promise<VerifiedPortalIdentity|null>;allowRequest:(r:Request)=>Promise<boolean>;db:ContactControlDb};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
async function read(r:Request){
 if(r.headers.get('Content-Type')?.split(';')[0]?.trim()!=='application/json'||!r.body)throw Error('body');
 const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let length=0,text='';
 try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>4096){await reader.cancel();throw Error('size');}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}finally{reader.releaseLock();}
}
export function maakContactControlHttp(deps:Deps){
 if(new URL(deps.origin).origin!==deps.origin||!deps.origin.startsWith('https://')||deps.internalIssuer===deps.externalIssuer||typeof deps.db?.query!=='function')throw Error('Invalid contact control configuration');
 return async(r:Request)=>{
  const fail=(status:number)=>json(status,{ok:false});
  try{
   const u=new URL(r.url);if(u.origin!==deps.origin||u.pathname!=='/api/internal/connect/contacttoegang'||u.search)return fail(404);
   if(r.method!=='POST')return fail(405);
   if(r.headers.get('Origin')!==deps.origin)return fail(403);
   const token=(r.headers.get('Authorization')??'').match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i)?.[1];if(!token)return fail(401);
   if(await deps.allowRequest(r)!==true)return fail(429);
   const actor=await deps.verify(token);if(!actor||actor.issuer!==deps.internalIssuer||actor.emailVerified!==true||!uuid.test(actor.subject))return fail(401);
   let cmd;try{cmd=contactControlCommand.parse(await read(r));}catch{return fail(400);}
   const scope=[actor.subject,cmd.relatieId,cmd.contactpersoonId];
   const {rows}=cmd.actie==='lezen'?await deps.db.query(CONTACT_READ_SQL,scope):await deps.db.query(CONTACT_CHANGE_SQL,[...scope,cmd.expectedRevision,cmd.geblokkeerd,cmd.reden]);
   if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('result' in rows[0]))return fail(503);
   const raw=rows[0].result;
   if(cmd.actie==='lezen'){const v=contactControlState.parse(raw);return v.relatieId===cmd.relatieId&&v.contactpersoonId===cmd.contactpersoonId?json(200,v):fail(503);}
   const v=contactControlResult.parse(raw);return v.relatieId===cmd.relatieId&&v.contactpersoonId===cmd.contactpersoonId&&v.revision===cmd.expectedRevision+1&&v.geblokkeerd===cmd.geblokkeerd&&(v.geblokkeerd||v.opgeschort===0)?json(200,v):fail(503);
  }catch(e){const error=e as {code?:string;message?:string};return fail(error.code==='42501'?403:['contact_control_conflict','contact_scope_conflict','onboarding_review_conflict'].includes(error.message??'')?409:503);}
 };
}
