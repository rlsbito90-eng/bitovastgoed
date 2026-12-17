import {createHmac} from 'node:crypto';
import {isIP} from 'node:net';
import {APPROVED_PRODUCTION_IDENTITY,isSellerWorkspacePath} from './production-boundary.mjs';
// No reuse of CRM ingress secret or HMAC namespace. Only the exact public
// origin and one validated platform edge header are acceptable.
// Source-controlled production edge approval, shared by build and runtime.
// External production edge verification passed 2026-12-10; use only the
// exact canonical origin, authenticated Vercel edge header and separate key.
export const APPROVED_EXTERNAL_EDGE=true;
export function makeExternalIngressKey({origin,secret,edgeVerified=false,sellerWorkspace=false}){
 if(edgeVerified!==true)return async()=>null;
 if(origin!==APPROVED_PRODUCTION_IDENTITY.portalOrigin||typeof secret!=='string'||!/^[a-f0-9]{64}$/.test(secret))throw Error('Invalid external ingress configuration');
 const key=Buffer.from(secret,'hex');
 return async request=>{
  try{
   const url=new URL(request.url);
   if(url.origin!==origin||request.method!=='POST'||request.headers.get('Origin')!==origin||(!url.pathname.startsWith('/api/portal/')&&!(sellerWorkspace===true&&isSellerWorkspacePath(url.pathname))))return null;
   const ip=request.headers.get('x-vercel-forwarded-for');
   if(typeof ip!=='string'||ip.length>45||ip!==ip.trim()||!isIP(ip)||ip.includes('%'))return null;
   const normalized=isIP(ip)===6?new URL('http://['+ip+']/').hostname:ip;
   return createHmac('sha256',key).update('bito-connect-external-pilot-v1\0'+normalized).digest('hex');
  }catch{return null;}
 };
}
