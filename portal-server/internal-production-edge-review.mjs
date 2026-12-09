// Boolean-only diagnostic on the unique staged deployment URL. Never uses
// the database, provider credentials or the canonical CRM alias.
import {isIP} from 'node:net';
import {INTERNAL_RELEASE_BRANCH,APPROVED_INTERNAL_TARGET} from './production-internal-db.mjs';
const samples=['192.0.2.19','198.51.100.27','203.0.113.31','2001:db8::19'];
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
export function productionEdgeReview(env,r){
 try{
  const host=env.VERCEL_URL??'',u=new URL(r.url),sha=env.BITO_CONNECT_INTERNAL_EXPECTED_COMMIT??'';
  if(r.method!=='GET'||u.pathname!=='/api/internal/connect/accounts'||u.search!=='?edge-review=1'||u.hash||
    !/^bitovastgoed-[a-z0-9]+-bitovastgoed\.vercel\.app$/.test(host)||u.origin!=='https://'+host||
    env.VERCEL!=='1'||env.VERCEL_ENV!=='production'||env.VERCEL_TARGET_ENV!=='production'||env.VERCEL_PROJECT_ID!==APPROVED_INTERNAL_TARGET.projectId||
    env.VERCEL_GIT_PROVIDER!=='github'||env.VERCEL_GIT_REPO_OWNER!=='rlsbito90-eng'||env.VERCEL_GIT_REPO_SLUG!=='bitovastgoed'||
    env.VERCEL_GIT_COMMIT_REF!==INTERNAL_RELEASE_BRANCH||!/^[a-f0-9]{40}$/.test(sha)||env.VERCEL_GIT_COMMIT_SHA!==sha)return null;
  const v=r.headers.get('x-vercel-forwarded-for')??'',f=r.headers.get('x-forwarded-for')??'';
  return new Response(JSON.stringify({ok:true,validSingle:!!isIP(v)&&v===v.trim()&&!v.includes('%'),sampleReflected:samples.includes(v),sampleContained:samples.some(s=>v.includes(s)),forwardedMatches:v===f&&!!v}),{status:200,headers});
 }catch{return null;}
}
