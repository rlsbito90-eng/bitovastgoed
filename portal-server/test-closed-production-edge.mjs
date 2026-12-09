import {test} from 'node:test';
import assert from 'node:assert/strict';
import {closedProductionEdgeApproved,closedProductionEdgeReview} from './closed-production-edge.mjs';
import {APPROVED_PRODUCTION_IDENTITY as id} from './production-boundary.mjs';
import {assertClosedProductionBuild} from '../connect-hosting/production-closed-build.mjs';
const now=Date.now(),host='bito-connect-production-example-bitovastgoed.vercel.app',sha='a'.repeat(40);
const env={VERCEL:'1',VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',VERCEL_PROJECT_ID:id.projectId,VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:'integration/connect-crm-20261208',VERCEL_GIT_COMMIT_SHA:sha,VERCEL_URL:host,
 BITO_CONNECT_PRODUCTION_ENABLED:'false',BITO_CONNECT_PRODUCTION_CRM_REF:id.crmProjectRef,BITO_CONNECT_PRODUCTION_EXTERNAL_REF:id.externalProjectRef,BITO_CONNECT_PRODUCTION_ORIGIN:id.portalOrigin,BITO_CONNECT_PRODUCTION_CRM_POOLER_HOST:id.crmPoolerHost,BITO_CONNECT_PRODUCTION_EXTERNAL_POOLER_HOST:id.externalPoolerHost,
 BITO_CONNECT_CLOSED_EDGE_COMMIT:sha,BITO_CONNECT_CLOSED_EDGE_START_MS:String(now-1000),BITO_CONNECT_CLOSED_EDGE_EXPIRES_MS:String(now+1200000)};
const url='https://'+host+'/api/portal/account/status?edge-review=1';
test('exact closed staged production build and bounded probe',async()=>{
 assert.equal(closedProductionEdgeApproved(env,now),true);assert.equal(assertClosedProductionBuild(env),true);
 const r=closedProductionEdgeReview(env,new Request(url,{headers:{'x-vercel-forwarded-for':'192.0.2.19','x-forwarded-for':'192.0.2.19'}}),now);
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,validSingle:true,sampleReflected:true,sampleContained:true,forwardedMatches:true});
 assert.equal(r.headers.get('Cache-Control'),'private, no-store');
});
test('refuses live config, wrong identities, stale and excessively long expiry',()=>{
 for(const patch of [{BITO_CONNECT_PRODUCTION_ENABLED:'true'},{BITO_CONNECT_PRODUCTION_PILOT_ENABLED:'false'},{BITO_CONNECT_PRODUCTION_INGRESS_SECRET:'synthetic'},{BITO_CONNECT_PRODUCTION_EXPECTED_COMMIT:sha},{VERCEL_ENV:'preview'},{VERCEL_TARGET_ENV:'preview'},{VERCEL_PROJECT_ID:'other'},{VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)},{BITO_CONNECT_CLOSED_EDGE_COMMIT:undefined},{BITO_CONNECT_CLOSED_EDGE_START_MS:String(now+10000)},{BITO_CONNECT_CLOSED_EDGE_EXPIRES_MS:String(now-1)},{BITO_CONNECT_CLOSED_EDGE_EXPIRES_MS:String(now+3600001)},{BITO_CONNECT_CLOSED_EDGE_EXTRA:'x'}]){
  assert.equal(closedProductionEdgeApproved({...env,...patch},now),false);assert.equal(closedProductionEdgeReview({...env,...patch},new Request(url),now),null);assert.throws(()=>assertClosedProductionBuild({...env,...patch}));
 }
});
test('expires at exact boundary and never exposes canonical or branch aliases',()=>{
 assert.equal(closedProductionEdgeReview(env,new Request(url),Number(env.BITO_CONNECT_CLOSED_EDGE_EXPIRES_MS)),null);
 for(const r of [new Request(url.replace(host,'connect.bitovastgoed.nl')),new Request(url.replace(host,'bito-connect-production.vercel.app')),new Request(url.replace(host,'bito-connect-production-git-integration-con-775e02-bitovastgoed.vercel.app')),new Request(url,{method:'POST'}),new Request(url.split('?')[0]),new Request(url+'&x=1'),new Request(url.replace('status','aanbod'))])assert.equal(closedProductionEdgeReview(env,r,now),null);
});
