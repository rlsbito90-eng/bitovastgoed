import {test} from 'node:test';
import assert from 'node:assert/strict';
import {productionEdgeReview} from './internal-production-edge-review.mjs';
import {APPROVED_INTERNAL_TARGET,INTERNAL_RELEASE_BRANCH} from './production-internal-db.mjs';
const host='bitovastgoed-example-bitovastgoed.vercel.app',sha='a'.repeat(40);
const env={VERCEL:'1',VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',VERCEL_PROJECT_ID:APPROVED_INTERNAL_TARGET.projectId,VERCEL_URL:host,VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:INTERNAL_RELEASE_BRANCH,VERCEL_GIT_COMMIT_SHA:sha,BITO_CONNECT_INTERNAL_EXPECTED_COMMIT:sha};
const url='https://'+host+'/api/internal/connect/accounts?edge-review=1';
test('stage-only edge diagnostic returns only booleans and no raw IP',async()=>{
 const r=productionEdgeReview(env,new Request(url,{headers:{'x-vercel-forwarded-for':'192.0.2.19','x-forwarded-for':'192.0.2.19'}}));
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,validSingle:true,sampleReflected:true,sampleContained:true,forwardedMatches:true});
});
test('canonical origin, preview, different source or malformed probe cannot use diagnostic',()=>{
 for(const patch of [{VERCEL_ENV:'preview'},{VERCEL_PROJECT_ID:'other'},{VERCEL_GIT_COMMIT_REF:'HEAD'},{VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)},{BITO_CONNECT_INTERNAL_EXPECTED_COMMIT:undefined}])assert.equal(productionEdgeReview({...env,...patch},new Request(url)),null);
 for(const r of [new Request(url,{method:'POST'}),new Request(url.replace(host,'bitovastgoed.vercel.app')),new Request(url.replace('accounts','publicatie')),new Request(url+'&x=1')])assert.equal(productionEdgeReview(env,r),null);
});
