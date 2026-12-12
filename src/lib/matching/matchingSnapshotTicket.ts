// V84.4A: staging-only, read-only snapshot continuity without a shared cache.
// UUIDv8 envelope: 32-bit expiry (seconds), 90-bit truncated HMAC-SHA256.
// Not an authentication credential; every request must independently pass RLS.
// Server-only key, distinct per environment/revision, never supplied by a client.
import {MATCH_ENGINE} from './mobileMatchingProjection';
type Scope={userId:string;objectId:string;revision:string};
const TTL=120;
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const format=(s:string)=>s.slice(0,8)+'-'+s.slice(8,12)+'-'+s.slice(12,16)+'-'+s.slice(16,20)+'-'+s.slice(20);
export interface MatchingSnapshotTicket {
 issue(scope:Scope,now:number):Promise<{id:string;expires:number}>;
 verify(id:string,scope:Scope,now:number):Promise<number|null>;
}
export function createMatchingSnapshotTicket(secret:Uint8Array,namespace:string):MatchingSnapshotTicket {
 if(!(secret instanceof Uint8Array)||secret.length!==32||new Set(secret).size<2||!namespace||namespace.length>200)
  throw Error('Invalid snapshot signing configuration');
 const key=crypto.subtle.importKey('raw',new Uint8Array(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 async function envelope(scope:Scope,expiry:number) {
  const message=new TextEncoder().encode(JSON.stringify(['bito-matching-read-ticket-v1',namespace,MATCH_ENGINE,scope.userId,scope.objectId,scope.revision,expiry]));
  const mac=new Uint8Array(await crypto.subtle.sign('HMAC',await key,message));
  const bytes=new Uint8Array(16);new DataView(bytes.buffer).setUint32(0,expiry);
  bytes.set(mac.subarray(0,12),4);
  bytes[6]=(bytes[6]&15)|128;bytes[8]=(bytes[8]&63)|128;
  return format(hex(bytes));
 }
 function second(now:number){return Number.isSafeInteger(now)&&now>=0?Math.floor(now/1000):NaN;}
 return {
  async issue(scope,now){
   const expiry=second(now)+TTL;
   if(!Number.isSafeInteger(expiry)||expiry>0xffffffff)throw Error('Invalid snapshot clock');
   return {id:await envelope(scope,expiry),expires:expiry*1000};
  },
  async verify(id,scope,now){
   if(typeof id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id))return null;
   const expiry=parseInt(id.slice(0,8),16),current=second(now);
   if(!Number.isSafeInteger(current)||expiry<=current||expiry>current+TTL)return null;
   const expected=await envelope(scope,expiry);
   let diff=0;for(let i=0;i<36;i++)diff|=id.charCodeAt(i)^expected.charCodeAt(i);
   return diff===0?expiry*1000:null;
  }
 };
}
