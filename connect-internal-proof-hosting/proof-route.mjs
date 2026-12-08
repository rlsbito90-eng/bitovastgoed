// Ephemeral preview-only proof. No app routes, no live CRM data, no raw IPs.
import {createHash,timingSafeEqual} from 'node:crypto';
import {INTERNAL_DB_PORTS} from '../portal-server/production-internal-db.mjs';
import {proveInternalConnection} from '../portal-server/internal-connection-proof.mjs';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const reply=(body,status)=>new Response(JSON.stringify(body),{status,headers});
const no=(status=404)=>reply({ok:false},status);
const hex=/^[a-f0-9]{64}$/;
async function emptyBody(r){
 if(r.body===null)return true;
 const length=r.headers.get('content-length');if(length!==null&&length!=='0')return false;
 const reader=r.body.getReader();let timer;
 try{return await Promise.race([(async()=>{for(let i=0;i<4;i++){const c=await reader.read();if(c.done)return true;if(c.value?.byteLength!==0)return false;}return false;})(),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),1500);})]);}
 finally{clearTimeout(timer);void reader.cancel().catch(()=>{});}
}
export function makeInternalProofFetch(env,prove=proveInternalConnection,now=()=>Date.now()){
 return async r=>{
  try{
   const host=env.VERCEL_URL??'',u=new URL(r.url),expires=Number(env.BITO_CONNECT_INTERNAL_PROOF_EXPIRES_MS),time=now();
   if(env.VERCEL!=='1'||env.VERCEL_ENV!=='preview'||env.VERCEL_TARGET_ENV!=='preview'||env.VERCEL_PROJECT_ID!=='prj_QMx7ArR38iYAz1WApdqKYqWBOzkn'||env.BITO_CONNECT_INTERNAL_PROOF_ENABLED!=='true'||env.BITO_CONNECT_INTERNAL_ENABLED!=='false'||env.BITO_CONNECT_PRODUCTION_ENABLED!=='false'||!/^[a-z0-9][a-z0-9-]{0,62}\.vercel\.app$/.test(host)||!Number.isFinite(time)||!Number.isSafeInteger(expires)||expires<=time||expires-time>15*60*1000)return no();
   if(u.origin!=='https://'+host||u.pathname!=='/api/proof'||u.search||u.hash||r.method!=='POST')return no();
   const origin=r.headers.get('origin');if(origin!==null&&origin!==u.origin)return no(403);
   const token=r.headers.get('x-bito-proof-token')??'',expected=env.BITO_CONNECT_INTERNAL_PROOF_TOKEN_SHA256??'';
   if(!hex.test(token)||!hex.test(expected)||!timingSafeEqual(createHash('sha256').update(token,'utf8').digest(),Buffer.from(expected,'hex')))return no(403);
   const kind=r.headers.get('x-bito-proof-kind')??'';
   if(!INTERNAL_DB_PORTS.includes(kind)||!await emptyBody(r))return no();
   const v=await prove(env,kind,{now:time});
   if(v?.ok!==true||v.kind!==kind||v.readOnly!==true||v.identityVerified!==true||v.negativeSessionVerified!==(kind==='account'))return no(503);
   return reply({ok:true,kind,readOnly:true,identityVerified:true,negativeSessionVerified:kind==='account'},200);
  }catch{return no(503);}
 };
}
export const fetchInternalProof=makeInternalProofFetch(process.env);
