// Separate diagnostic only; never imported by the normal Connect hosting.
import {createHash,timingSafeEqual} from 'node:crypto';
import {PRODUCTION_DB_PORTS} from '../portal-server/production-db.mjs';
import {proveClosedProductionConnection} from '../portal-server/production-connection-proof.mjs';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const reply=(body,status)=>new Response(JSON.stringify(body),{status,headers});
const hostPattern=/^[a-z0-9][a-z0-9-]{0,62}\.vercel\.app$/;
const hashPattern=/^[a-f0-9]{64}$/;
export function makeClosedProofFetch(env,prove=proveClosedProductionConnection){
 return async request=>{
  try{
   const host=env.VERCEL_URL??'',url=new URL(request.url);
   if(!hostPattern.test(host)||url.origin!=='https://'+host||url.pathname!=='/api/proof'||url.search||request.method!=='POST'||request.body!==null)return reply({ok:false},404);
   const origin=request.headers.get('Origin');
   if(origin!==null&&origin!==url.origin)return reply({ok:false},403);
   // Deployment protection is independent; possession of a short-lived high
   // entropy token is an additional requirement, not a bypass for Vercel SSO.
   const token=request.headers.get('x-bito-proof-token')??'',expected=env.BITO_CONNECT_PRODUCTION_PROOF_TOKEN_SHA256??'';
   if(!hashPattern.test(token)||!hashPattern.test(expected)||!timingSafeEqual(createHash('sha256').update(token,'utf8').digest(),Buffer.from(expected,'hex')))return reply({ok:false},403);
   const kind=request.headers.get('x-bito-proof-kind')??'';
   if(!PRODUCTION_DB_PORTS.includes(kind))return reply({ok:false},404);
   const result=await prove(env,kind);
   if(result?.ok!==true||result.kind!==kind||result.identityVerified!==true||result.readOnly!==true||
    result.closedGateVerified!==(kind==='activation')||result.negativeSessionVerified!==(kind==='session'))return reply({ok:false},503);
   return reply({ok:true,kind,identityVerified:true,readOnly:true,closedGateVerified:kind==='activation',negativeSessionVerified:kind==='session'},200);
  }catch{return reply({ok:false},503);}
 };
}
export const fetchClosedProof=makeClosedProofFetch(process.env);
