import {createHmac} from 'node:crypto';
import {isIP} from 'node:net';
// This is a candidate adapter. The hosting proof must independently establish
// that the platform overwrites its edge headers before enabling this function.
// Never accept X-Forwarded-For, Forwarded or X-Real-IP as fallback.
export function makeInternalIngressKey({origin,secret,edgeVerified=false}){
 if(edgeVerified!==true)return async()=>null;
 if(typeof secret!=='string'||!/^[a-f0-9]{64}$/.test(secret)||typeof origin!=='string'||new URL(origin).origin!==origin||!origin.startsWith('https://'))throw Error('Invalid internal ingress configuration');
 const key=Buffer.from(secret,'hex');
 return async request=>{
  try{
   const u=new URL(request.url);
   if(u.origin!==origin||request.method!=='POST'||request.headers.get('Origin')!==origin)return null;
   const ip=request.headers.get('x-vercel-forwarded-for');
   if(typeof ip!=='string'||ip.length>45||ip!==ip.trim()||!isIP(ip)||ip.includes('%'))return null;
   // WHATWG URL canonicalizes equivalent IPv6 representations.
   const normalized=isIP(ip)===6?new URL('http://['+ip+']/').hostname:ip;
   return createHmac('sha256',key).update('bito-connect-internal-v1\0'+normalized).digest('hex');
  }catch{return null;}
 };
}
