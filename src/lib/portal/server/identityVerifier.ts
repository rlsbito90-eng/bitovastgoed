import { createClient } from '@supabase/supabase-js';
import type { VerifiedPortalIdentity } from '../accountToegang';
import type {RegistrationQuery} from './accountStatusDb';

export type VerifiedUser = VerifiedPortalIdentity & { readonly sessionId?:string };
/** Must use the current external provider's authoritative session store, never JWT claims alone. */
export type LiveSessionCheck=(issuer:string,subject:string,sessionId:string)=>Promise<boolean>;
interface AuthProof {
  claims(token:string):Promise<unknown>;
  user(token:string):Promise<unknown>;
  sessionActive?:LiveSessionCheck;
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const record=(v:unknown):v is Record<string,unknown>=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v);
const issuerPattern=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
const tokenPattern=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export const LIVE_SESSION_SQL='select bito_connect_auth.session_exists($1::uuid,$2::uuid) as allowed';
/** The database port belongs to the EXTERNAL auth project, with execute
 * permission on the private boolean function only. A matching issuer label
 * is not a substitute for checking the actual connection target at release. */
export function maakLiveSessionCheck(db:RegistrationQuery,externalIssuer:string):LiveSessionCheck{
 return maakProviderSessionCheck(db,externalIssuer,LIVE_SESSION_SQL);
}
export const CRM_LIVE_SESSION_SQL='select bito_portal_private.runtime_internal_session_exists($1::uuid,$2::uuid) as allowed';
/** Separate private CRM gate; never use the external session port. */
export function maakCrmLiveSessionCheck(db:RegistrationQuery,internalIssuer:string):LiveSessionCheck{
 return maakProviderSessionCheck(db,internalIssuer,CRM_LIVE_SESSION_SQL);
}
function maakProviderSessionCheck(db:RegistrationQuery,externalIssuer:string,sql:typeof LIVE_SESSION_SQL|typeof CRM_LIVE_SESSION_SQL):LiveSessionCheck{
 if(!issuerPattern.test(externalIssuer)||typeof db?.query!=='function')throw Error('Invalid provider session configuration');
 return async(issuer,subject,sessionId)=>{
  if(issuer!==externalIssuer||!uuid.test(subject)||!uuid.test(sessionId))return false;
  const {rows}=await db.query(sql,[subject,sessionId]);
  if(rows.length!==1||!record(rows[0])||typeof rows[0].allowed!=='boolean')throw Error('Invalid session response');
  return rows[0].allowed;
 };
}

/** Only a trusted server may instantiate this. The proof adapter MUST verify
 * the JWT signature against the configured issuer, and retrieve the current user.
 * Neither user_metadata nor app_metadata is accepted as CRM authorization. */
export function maakIdentityVerifier(issuer:string,proof:AuthProof,now=()=>Date.now(),includeSession=false){
 if(includeSession&&typeof proof.sessionActive!=='function')throw Error('Live session verification required');
 return async(token:string):Promise<VerifiedUser|null>=>{
  try{
   if(!issuerPattern.test(issuer)||typeof token!=='string'||token.length>8192||!tokenPattern.test(token))return null;
   const claims=await proof.claims(token);
   if(!record(claims)||claims.iss!==issuer||claims.aud!=='authenticated'||claims.role!=='authenticated'||
    claims.is_anonymous===true||typeof claims.sub!=='string'||!uuid.test(claims.sub)||
    typeof claims.session_id!=='string'||!uuid.test(claims.session_id)||
    typeof claims.exp!=='number'||!Number.isFinite(claims.exp)||claims.exp<=now()/1000||
    (claims.nbf!==undefined&&(typeof claims.nbf!=='number'||!Number.isFinite(claims.nbf)||claims.nbf>now()/1000)))return null;
   const user=await proof.user(token);
   if(!record(user)||user.id!==claims.sub||user.is_anonymous===true||user.deleted_at!=null||typeof user.email!=='string'||!user.email.trim()||
     typeof user.email_confirmed_at!=='string'||!Number.isFinite(Date.parse(user.email_confirmed_at))||Date.parse(user.email_confirmed_at)>now())return null;
   if(user.banned_until!=null&&(typeof user.banned_until!=='string'||!Number.isFinite(Date.parse(user.banned_until))||Date.parse(user.banned_until)>now()))return null;
   if(proof.sessionActive&&await proof.sessionActive(issuer,claims.sub,claims.session_id)!==true)return null;
   if(claims.exp<=now()/1000)return null;
   return {issuer,subject:claims.sub,emailVerified:true,...(includeSession?{sessionId:claims.session_id}:{})};
  }catch{return null;}
 };
}
export function maakSupabaseIdentityVerifier(config:{issuer:string;publishableKey:string;sessionActive?:LiveSessionCheck;includeSession?:boolean}):((token:string)=>Promise<VerifiedUser|null>){
 if(!issuerPattern.test(config.issuer)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey))
  throw new Error('Ongeldige server-authconfiguratie');
 const client=createClient(config.issuer.slice(0,-'/auth/v1'.length),config.publishableKey,{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)})},
 });
 return maakIdentityVerifier(config.issuer,{
  sessionActive:config.sessionActive,
  async claims(token){const {data,error}=await client.auth.getClaims(token);return error?null:data?.claims??null;},
  async user(token){const {data,error}=await client.auth.getUser(token);return error?null:data.user;},
 },()=>Date.now(),config.includeSession===true);
}
