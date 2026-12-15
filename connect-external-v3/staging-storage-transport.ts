// Server-only staging Storage SDK binding. No enrollment, credentials or runtime activation.
// The Storage gateway must independently enforce the installed exact-job RLS gate.
import {createClient} from '@supabase/supabase-js';
import {bindPrivateStorageToTransfer,createPrivateStorageAdapter,type TransferStorageScope} from './private-storage-adapter';
import type {PrivateStorage} from './intake-file-worker';

const REF='omdxaxicsolspjzbsjfb';
const ORIGIN='https://'+REF+'.supabase.co';
const ISSUER=ORIGIN+'/auth/v1';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const PATH=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/documenten\/connect_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png)$/;
type Config={projectRef:string;publishableKey:string;token:string;subject:string;sessionId:string;scope:TransferStorageScope};
const reject=():never=>{throw Error('Staging storage authorization rejected');};
const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function assertStagingWorkerProof(claims:unknown,user:unknown,subject:string,sessionId:string,now=Date.now()){
 if(!isRecord(claims)||!isRecord(user)||claims.iss!==ISSUER||claims.aud!=='authenticated'||claims.role!=='authenticated'||claims.is_anonymous!==false||claims.sub!==subject||claims.session_id!==sessionId||!UUID.test(subject)||!UUID.test(sessionId)||typeof claims.exp!=='number'||!Number.isFinite(claims.exp)||claims.exp<=now/1000||
    (claims.nbf!==undefined&&(typeof claims.nbf!=='number'||!Number.isFinite(claims.nbf)||claims.nbf>now/1000))||
    user.id!==subject||user.is_anonymous===true||user.deleted_at!=null||typeof user.email_confirmed_at!=='string'||!Number.isFinite(Date.parse(user.email_confirmed_at))||Date.parse(user.email_confirmed_at)>now||
    (user.banned_until!=null&&(typeof user.banned_until!=='string'||!Number.isFinite(Date.parse(user.banned_until))||Date.parse(user.banned_until)>now)))reject();
 return claims.exp as number;
}
export function assertStagingStorageRequest(url:string,method:string,path:string){
 const u=new URL(url);
 if(!PATH.test(path)||u.origin!==ORIGIN||u.username||u.password||u.search||u.hash)reject();
 const exact='/storage/v1/object/bito-objecten/'+path;
 const authenticated='/storage/v1/object/authenticated/bito-objecten/'+path;
 if(!(method==='POST'&&u.pathname===exact)&&!(method==='GET'&&(u.pathname===exact||u.pathname===authenticated)))reject();
}
function boundedFetch(input:RequestInfo|URL,init:RequestInit|undefined,validate:(url:string,method:string)=>void){
 const url=input instanceof Request?input.url:String(input);
 const method=(init?.method??(input instanceof Request?input.method:'GET')).toUpperCase();
 validate(url,method);
 return fetch(input,{...init,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
}
function errorShape(error:unknown){
 if(!error)return null;
 return {statusCode:isRecord(error)&&error.statusCode!=null?String(error.statusCode):undefined,code:isRecord(error)&&error.code!=null?String(error.code):undefined};
}
export async function createV3StagingStorage(config:Config):Promise<PrivateStorage>{
 if(typeof window!=='undefined'||config.projectRef!==REF||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey)||!TOKEN.test(config.token)||config.token.length>8192||!UUID.test(config.subject)||!UUID.test(config.sessionId)||!PATH.test(config.scope.path))reject();
 const {publishableKey,token,subject,sessionId}=config;
 const scope=Object.freeze({...config.scope});
 bindPrivateStorageToTransfer({async putIfAbsent(){reject()},async read(){return reject()}},scope);
 const auth=createClient(ORIGIN,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>boundedFetch(input,init,(url,method)=>{
  const u=new URL(url);
  if(u.origin!==ORIGIN||u.username||u.password||u.search||u.hash||!['GET','POST'].includes(method)||!['/auth/v1/.well-known/jwks.json','/auth/v1/user'].includes(u.pathname))reject();
 })}});
 const proof=await auth.auth.getClaims(token);if(proof.error)reject();
 const identity=await auth.auth.getUser(token);if(identity.error)reject();
 const expires=assertStagingWorkerProof(proof.data?.claims,identity.data?.user,subject,sessionId);
 const client=createClient(ORIGIN,publishableKey,{
  accessToken:async()=>{if(expires<=Date.now()/1000)reject();return token},
  global:{fetch:(input,init)=>boundedFetch(input,init,(url,method)=>{
   if(expires<=Date.now()/1000)reject();
   assertStagingStorageRequest(url,method,scope.path);
  })}
 });
 const adapter=createPrivateStorageAdapter({from:bucket=>{
  if(bucket!=='bito-objecten')reject();
  const storage=client.storage.from(bucket);
  return {async upload(path,bytes,options){const {error}=await storage.upload(path,new Blob([Uint8Array.from(bytes)],{type:options.contentType}),options);return {error:errorShape(error)};},async download(path){const {data,error}=await storage.download(path);return {data,error:errorShape(error)};}};
 }});
 return bindPrivateStorageToTransfer(adapter,scope);
}
