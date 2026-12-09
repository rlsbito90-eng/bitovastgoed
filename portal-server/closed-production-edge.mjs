import {isIP} from 'node:net';
import {APPROVED_PRODUCTION_IDENTITY as id,APPROVED_PRODUCTION_TARGETS} from './production-boundary.mjs';
// This module is included only in the special closed, staged production proof.
// No provider clients, SQL transports, credentials or authorization can enter.
const samples=['192.0.2.19','198.51.100.27','203.0.113.31','2001:db8::19'];
const prefix='BITO_CONNECT_CLOSED_EDGE_';
const keys=['COMMIT','START_MS','EXPIRES_MS'];
const maxDuration=60*60*1000;
const sha=/^[a-f0-9]{40}$/;
const timestamp=/^[1-9][0-9]{12}$/;
const hostPattern=/^bito-connect-production-[a-z0-9]+-bitovastgoed\.vercel\.app$/;
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
export function closedProductionEdgeApproved(env,now=Date.now()){
 const start=env[prefix+'START_MS']??'',end=env[prefix+'EXPIRES_MS']??'',commit=env[prefix+'COMMIT']??'';
 if(APPROVED_PRODUCTION_TARGETS!==null||env.VERCEL!=='1'||env.VERCEL_ENV!=='production'||env.VERCEL_TARGET_ENV!=='production'||env.VERCEL_PROJECT_ID!==id.projectId||
 env.VERCEL_GIT_PROVIDER!=='github'||env.VERCEL_GIT_REPO_OWNER!=='rlsbito90-eng'||env.VERCEL_GIT_REPO_SLUG!=='bitovastgoed'||env.VERCEL_GIT_COMMIT_REF!=='integration/connect-crm-20261208'||
 !sha.test(commit)||env.VERCEL_GIT_COMMIT_SHA!==commit||env.BITO_CONNECT_PRODUCTION_ENABLED!=='false'||
 env.BITO_CONNECT_PRODUCTION_CRM_REF!==id.crmProjectRef||env.BITO_CONNECT_PRODUCTION_EXTERNAL_REF!==id.externalProjectRef||env.BITO_CONNECT_PRODUCTION_ORIGIN!==id.portalOrigin||
 env.BITO_CONNECT_PRODUCTION_CRM_POOLER_HOST!==id.crmPoolerHost||env.BITO_CONNECT_PRODUCTION_EXTERNAL_POOLER_HOST!==id.externalPoolerHost||
 Object.keys(env).some(k=>k.startsWith(prefix)&&!keys.includes(k.slice(prefix.length)))||
 Object.keys(env).some(k=>/^(BITO_CONNECT_PRODUCTION_PILOT_|BITO_CONNECT_PRODUCTION_LEGAL_DOCUMENTS|BITO_CONNECT_PRODUCTION_INGRESS_SECRET|BITO_CONNECT_PRODUCTION_EXPECTED_COMMIT)/.test(k)&&env[k]!==undefined)||
 !timestamp.test(start)||!timestamp.test(end)||!Number.isFinite(now)||Number(start)>now||Number(end)<=now||Number(end)-Number(start)>maxDuration)return false;
 return true;
}
export function closedProductionEdgeReview(env,r,now=Date.now()){
 try{
  if(!closedProductionEdgeApproved(env,now))return null;
  const host=env.VERCEL_URL??'',u=new URL(r.url);
  if(!hostPattern.test(host)||u.origin!=='https://'+host||r.method!=='GET'||u.pathname!=='/api/portal/account/status'||u.search!=='?edge-review=1'||u.hash)return null;
  const v=r.headers.get('x-vercel-forwarded-for')??'',f=r.headers.get('x-forwarded-for')??'';
  return new Response(JSON.stringify({ok:true,validSingle:!!isIP(v)&&v===v.trim()&&!v.includes('%'),sampleReflected:samples.includes(v),sampleContained:samples.some(s=>v.includes(s)),forwardedMatches:v===f&&!!v}),{status:200,headers});
 }catch{return null;}
}
