import {createClient} from '@supabase/supabase-js';
import {normalizedEmail} from './crmPartyMatch';
import type {InboxIdentity} from './accountInboxService';
const issuerPattern=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
/** Re-read the applicant at the fixed external identity provider. No CRM Auth
 * admin credentials, metadata-based roles, arbitrary endpoints or mutations. */
export function maakApplicantLookup(externalIssuer:string,internalIssuer:string,lookup:(subject:string)=>Promise<unknown>,now=()=>Date.now()){
 if(!issuerPattern.test(externalIssuer)||!issuerPattern.test(internalIssuer)||externalIssuer===internalIssuer)throw Error('Separate identity providers required');
 return async(issuer:string,subject:string):Promise<InboxIdentity|null>=>{
  if(issuer!==externalIssuer||!uuid.test(subject))return null;
  try{
   const user=await lookup(subject);
   if(!object(user)||user.id!==subject||user.is_anonymous===true||user.deleted_at!=null)return null;
   if(user.banned_until!=null&&(typeof user.banned_until!=='string'||!Number.isFinite(Date.parse(user.banned_until))||Date.parse(user.banned_until)>now()))return null;
   const email=typeof user.email==='string'?normalizedEmail(user.email):null;
   const verified=!!email&&typeof user.email_confirmed_at==='string'&&Number.isFinite(Date.parse(user.email_confirmed_at))&&Date.parse(user.email_confirmed_at)<=now();
   return {issuer:externalIssuer,subject,emailVerified:verified,email:verified?email:null};
  }catch{return null;}
 };
}
/** Explicitly opt-in, server-only staging adapter. The external secret is
 * provisioned by an authorized operator, never from browser environment.
 * Calling this factory does not contact a provider. */
export function maakStagingApplicantLookup(config:{enabled:boolean;externalIssuer:string;internalIssuer:string;externalSecret:string}){
 if(typeof window!=='undefined'||config.enabled!==true||!issuerPattern.test(config.externalIssuer)||!issuerPattern.test(config.internalIssuer)||config.externalIssuer===config.internalIssuer||!/^sb_secret_[A-Za-z0-9_-]+$/.test(config.externalSecret))throw Error('Invalid staging identity directory configuration');
 const client=createClient(config.externalIssuer.slice(0,-'/auth/v1'.length),config.externalSecret,{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)})}
 });
 return maakApplicantLookup(config.externalIssuer,config.internalIssuer,async subject=>{const {data,error}=await client.auth.admin.getUserById(subject);return error?null:data?.user??null;});
}
