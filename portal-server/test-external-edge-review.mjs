import {test} from 'node:test';
import assert from 'node:assert/strict';
import {externalEdgeReview} from './external-edge-review.mjs';
import {APPROVED_PRODUCTION_IDENTITY} from './production-boundary.mjs';
const host='bito-connect-production-example-bitovastgoed.vercel.app',url='https://'+host+'/api/portal/account/status?edge-review=1';
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_PROJECT_ID:APPROVED_PRODUCTION_IDENTITY.projectId,VERCEL_URL:host,VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:'integration/connect-crm-20261208',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)};
test('exact protected preview diagnostic returns only booleans',async()=>{
 const r=externalEdgeReview(env,new Request(url,{headers:{'x-vercel-forwarded-for':'192.0.2.19','x-forwarded-for':'192.0.2.19'}}));
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,validSingle:true,sampleReflected:true,sampleContained:true,forwardedMatches:true});assert.equal(r.headers.get('cache-control'),'private, no-store');
});
test('no canonical domain, production target, other projects, unrelated requests or branch alias',()=>{
 for(const patch of [{VERCEL_ENV:'production'},{VERCEL_TARGET_ENV:'production'},{VERCEL_PROJECT_ID:'other'},{VERCEL_GIT_COMMIT_REF:'main'},{VERCEL_GIT_COMMIT_SHA:'head'}])assert.equal(externalEdgeReview({...env,...patch},new Request(url)),null);
 for(const r of [new Request(url,{method:'POST'}),new Request(url.replace(host,'connect.bitovastgoed.nl')),new Request(url.replace(host,'bito-connect-production-git-integration-con-775e02-bitovastgoed.vercel.app')),new Request(url.replace('status','aanbod')),new Request(url+'&x=1')])assert.equal(externalEdgeReview(env,r),null);
});
