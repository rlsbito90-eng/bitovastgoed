// Dedicated transfer worker: exact file lease, no broad service-role key.
// Provider session is verified and matched to the configured worker identity.
// Database lease issuance independently checks the live session and job scope.
import {createClient} from '@supabase/supabase-js';
import {APPROVED_PRODUCTION_IDENTITY} from '../portal-server/production-boundary.mjs';
import {createPrivateStorageAdapter,bindPrivateStorageToTransfer} from './private-storage-adapter.ts';
import type {AcquireTransferStorage,PrivateStorage} from './intake-file-worker.ts';
import type {DocumentDb} from './document-queue-worker.ts';

export const STORAGE_LEASE_SQL=Object.freeze({
 issue:'select seller_v3_review.issue_storage_worker_job($1::uuid,$2::uuid) as allowed',
 revoke:'select seller_v3_review.revoke_storage_worker_job($1::uuid,$2::uuid) as allowed'
});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pathPattern=new RegExp('^'+uuid.source.slice(1,-1)+'/documenten/connect_'+uuid.source.slice(1,-1)+'[.](pdf|jpg|png)$');
const deny=()=>{throw Error('Document storage lease unavailable');};
type Session={subject:string;sessionId:string;expiresAt:number;storage:PrivateStorage;close:()=>Promise<void>};
type Env=Record<string,string|undefined>;
async function command(db:DocumentDb,sql:string,fileId:string,sessionId:string){
 const {rows}=await db.query(sql,[fileId,sessionId]);
 return rows.length===1&&!!rows[0]&&typeof rows[0]==='object'&&Object.keys(rows[0]).length===1&&'allowed' in rows[0]&&rows[0].allowed===true;
}
/** Single active job for one provider session. Deny a second lease until the
 * first has been revoked, including after an ambiguous database response. */
export function bindStorageLeaseProvider(db:DocumentDb,session:Session,expectedSubject:string,now=()=>Date.now()):AcquireTransferStorage{
 if(!uuid.test(expectedSubject)||session.subject!==expectedSubject||!uuid.test(session.sessionId)||!Number.isFinite(session.expiresAt))deny();
 let active=false,poisoned=false;
 return async input=>{
  const scope=Object.freeze({...input});
  if(active||poisoned||session.expiresAt-now()<5*60*1000||!uuid.test(scope.fileId)||!pathPattern.test(scope.path)||!scope.path.includes('/documenten/connect_'+scope.fileId+'.'))deny();
  const storage=bindPrivateStorageToTransfer(session.storage,scope);
  active=true;
  const deadline=now()+4*60*1000;
  const revoke=async()=>{
   try{if(!await command(db,STORAGE_LEASE_SQL.revoke,scope.fileId,session.sessionId))deny();}
   catch{poisoned=true;deny();}
   finally{active=false;}
  };
  try{if(!await command(db,STORAGE_LEASE_SQL.issue,scope.fileId,session.sessionId))deny();}
  catch{poisoned=true;try{await revoke();}catch{}deny();}
  let closed=false;
  const assertActive=()=>{if(closed||poisoned||!active||session.expiresAt<=now()||deadline<=now())deny();};
  return {
   storage:Object.freeze({
    async putIfAbsent(path,bytes,mime){assertActive();await storage.putIfAbsent(path,bytes,mime);},
    async read(path){assertActive();return storage.read(path);}
   }),
   async close(){if(closed)return;closed=true;await revoke();}
  };
 };
}
export async function openProductionStorageSession(env:Env):Promise<Session>{
 const ref=APPROVED_PRODUCTION_IDENTITY.crmProjectRef;
 const subject=env.BITO_CONNECT_DOCUMENT_WORKER_STORAGE_SUBJECT??'';
 const key=env.BITO_CONNECT_DOCUMENT_WORKER_STORAGE_PUBLISHABLE_KEY??'';
 const email=env.BITO_CONNECT_DOCUMENT_WORKER_STORAGE_EMAIL??'';
 const password=env.BITO_CONNECT_DOCUMENT_WORKER_STORAGE_PASSWORD??'';
 if(env.BITO_CONNECT_DOCUMENT_WORKER_ENABLED!=='true'||env.BITO_CONNECT_DOCUMENT_WORKER_CRM_REF!==ref||
 env.BITO_CONNECT_DOCUMENT_WORKER_SCAN_PASSWORD!==undefined||env.VERCEL!==undefined||
 !uuid.test(subject)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)||!/^[^\s@]+@[^\s@]+$/.test(email)||
 password.length<32||password.length>256||password===env.BITO_CONNECT_DOCUMENT_WORKER_TRANSFER_PASSWORD||
 env.BITO_CONNECT_DOCUMENT_WORKER_STORAGE_SECRET!==undefined)deny();
 const origin='https://'+ref+'.supabase.co';
 const client=createClient(origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:(input,init)=>{
   const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
   if(url.origin!==origin)deny();
   return fetch(input,{...init,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  }}});
 const close=async()=>{const {error}=await client.auth.signOut({scope:'local'});if(error)deny();};
 try{
  const {data,error}=await client.auth.signInWithPassword({email,password});
  const token=data.session?.access_token;
  if(error||!token||data.user?.id!==subject)deny();
  const claimsResponse=await client.auth.getClaims(token);
  const claims=claimsResponse.data?.claims;
  const verified=await client.auth.getUser(token);
  const user=verified.data?.user;
  if(claimsResponse.error||verified.error||!claims||claims.iss!==origin+'/auth/v1'||claims.aud!=='authenticated'||claims.role!=='authenticated'||
  claims.is_anonymous!==false||claims.sub!==subject||typeof claims.session_id!=='string'||!uuid.test(claims.session_id)||
  typeof claims.exp!=='number'||!Number.isFinite(claims.exp)||claims.exp*1000-Date.now()<5*60*1000||
  !user||user.id!==subject||user.is_anonymous===true||user.email?.toLowerCase()!==email.toLowerCase()||!user.email_confirmed_at)deny();
  return {subject,sessionId:claims.session_id,expiresAt:claims.exp*1000,storage:createPrivateStorageAdapter(client.storage),close};
 }catch{await close().catch(()=>{});deny();throw Error('Document storage session unavailable');}
}
