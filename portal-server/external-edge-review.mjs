import {isIP} from 'node:net';
import {APPROVED_PRODUCTION_IDENTITY,APPROVED_PRODUCTION_TARGETS} from './production-boundary.mjs';
// Protected Preview only. No raw address, token, personal information, DB
// connection or authorization result can leave this diagnostic.
const samples=['192.0.2.19','198.51.100.27','203.0.113.31','2001:db8::19'];
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
export function externalEdgeReview(env,r){
 try{
  const host=env.VERCEL_URL??'',u=new URL(r.url);
  if(APPROVED_PRODUCTION_TARGETS!==null||env.VERCEL!=='1'||env.VERCEL_ENV!=='preview'||env.VERCEL_TARGET_ENV!=='preview'||env.VERCEL_PROJECT_ID!==APPROVED_PRODUCTION_IDENTITY.projectId||
  env.VERCEL_GIT_PROVIDER!=='github'||env.VERCEL_GIT_REPO_OWNER!=='rlsbito90-eng'||env.VERCEL_GIT_REPO_SLUG!=='bitovastgoed'||env.VERCEL_GIT_COMMIT_REF!=='integration/connect-crm-20261208'||!/^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA??'')||
  !/^bito-connect-production-[a-z0-9]+-bitovastgoed\.vercel\.app$/.test(host)||u.origin!=='https://'+host||r.method!=='GET'||u.pathname!=='/api/portal/account/status'||u.search!=='?edge-review=1'||u.hash)return null;
  const v=r.headers.get('x-vercel-forwarded-for')??'',f=r.headers.get('x-forwarded-for')??'';
  return new Response(JSON.stringify({ok:true,validSingle:!!isIP(v)&&v===v.trim()&&!v.includes('%'),sampleReflected:samples.includes(v),sampleContained:samples.some(s=>v.includes(s)),forwardedMatches:v===f&&!!v}),{status:200,headers});
 }catch{return null;}
}
