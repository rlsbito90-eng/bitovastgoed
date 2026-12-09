// Isolated, credential-free CRM edge diagnostic. Never include in main CRM output.
import {isIP} from 'node:net';
const project='prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh';
const branch='integration/connect-crm-20261208';
const samples=new Set(['192.0.2.19','198.51.100.27','203.0.113.31','2001:db8::19']);
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const reply=(body,status)=>new Response(JSON.stringify(body),{status,headers});
export function makeEdgeProof(env){
 return async r=>{
  try{
   const u=new URL(r.url),host=env.VERCEL_URL??'';
   if(env.VERCEL!=='1'||env.VERCEL_ENV!=='preview'||env.VERCEL_TARGET_ENV!=='preview'||env.VERCEL_PROJECT_ID!==project||env.VERCEL_GIT_COMMIT_REF!==branch||
   !/^bitovastgoed-[a-z0-9-]+\.vercel\.app$/.test(host)||u.origin!=='https://'+host||u.pathname!=='/api/edge-proof'||u.search||u.hash||r.method!=='GET')return reply({ok:false},404);
   const v=r.headers.get('x-vercel-forwarded-for')??'',f=r.headers.get('x-forwarded-for')??'';
   // Only booleans: never echo, store or hash an actual client IP.
   return reply({ok:true,validSingle:!!isIP(v)&&v===v.trim()&&!v.includes('%'),sampleReflected:samples.has(v),sampleContained:[...samples].some(s=>v.includes(s)),forwardedMatches:v===f&&!!v},200);
  }catch{return reply({ok:false},404);}
 };
}
export default {fetch:makeEdgeProof(process.env)};
