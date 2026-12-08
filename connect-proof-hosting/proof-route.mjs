// Separate diagnostic only; never imported by the normal Connect hosting.
import {createHash,timingSafeEqual} from 'node:crypto';
import {PRODUCTION_DB_PORTS} from '../portal-server/production-db.mjs';
import {proveClosedProductionConnection} from '../portal-server/production-connection-proof.mjs';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const reply=(body,status,reason)=>new Response(JSON.stringify(body),{status,headers:{...headers,'X-Bito-Proof-Result':reason??'pass'}});
// Vercel can wrap an empty POST in a ReadableStream rather than null.
// Inspect only empty chunks and stop on the first byte; no input is parsed.
async function emptyBody(request){
 if(request.body===null)return true;
 const length=request.headers.get('content-length');
 if(length!==null&&length!=='0')return false;
 const reader=request.body.getReader();let timer;
 try{
  return await Promise.race([
   (async()=>{for(let i=0;i<4;i++){const chunk=await reader.read();if(chunk.done)return true;if(chunk.value?.byteLength!==0)return false;}return false;})(),
   new Promise(resolve=>{timer=setTimeout(()=>resolve(false),1500);})
  ]);
 }finally{clearTimeout(timer);void reader.cancel().catch(()=>{});}
}
const hostPattern=/^[a-z0-9][a-z0-9-]{0,62}\.vercel\.app$/;
const hashPattern=/^[a-f0-9]{64}$/;
export function makeClosedProofFetch(env,prove=proveClosedProductionConnection){
 return async request=>{
  try{
   const host=env.VERCEL_URL??'',url=new URL(request.url);
   if(!hostPattern.test(host))return reply({ok:false},404,'host-config');
   if(url.origin!=='https://'+host||url.pathname!=='/api/proof'||url.search)return reply({ok:false},404,'request-target');
   if(request.method!=='POST')return reply({ok:false},404,'method');
   const origin=request.headers.get('Origin');
   if(origin!==null&&origin!==url.origin)return reply({ok:false},403,'origin');
   // Deployment protection is independent; possession of a short-lived high
   // entropy token is an additional requirement, not a bypass for Vercel SSO.
   const token=request.headers.get('x-bito-proof-token')??'',expected=env.BITO_CONNECT_PRODUCTION_PROOF_TOKEN_SHA256??'';
   if(!hashPattern.test(token)||!hashPattern.test(expected)||!timingSafeEqual(createHash('sha256').update(token,'utf8').digest(),Buffer.from(expected,'hex')))return reply({ok:false},403,'token');
   if(!await emptyBody(request))return reply({ok:false},404,'body');
   const kind=request.headers.get('x-bito-proof-kind')??'';
   if(!PRODUCTION_DB_PORTS.includes(kind))return reply({ok:false},404,'kind');
   const result=await prove(env,kind);
   if(result?.ok!==true||result.kind!==kind||result.identityVerified!==true||result.readOnly!==true||
    result.closedGateVerified!==(kind==='activation')||result.negativeSessionVerified!==(kind==='session'))return reply({ok:false},503,'unavailable');
   return reply({ok:true,kind,identityVerified:true,readOnly:true,closedGateVerified:kind==='activation',negativeSessionVerified:kind==='session'},200);
  }catch{return reply({ok:false},503,'unavailable');}
 };
}
export const fetchClosedProof=makeClosedProofFetch(process.env);
