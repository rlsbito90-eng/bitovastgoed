import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeEdgeProof} from './api/edge-proof.js';
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_PROJECT_ID:'prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh',VERCEL_GIT_COMMIT_REF:'integration/connect-crm-20261208',VERCEL_URL:'bitovastgoed-example-bitovastgoed.vercel.app'};
const origin='https://'+env.VERCEL_URL;
test('diagnostic exposes booleans only and detects injected sample',async()=>{
 const r=await makeEdgeProof(env)(new Request(origin+'/api/edge-proof',{headers:{'x-vercel-forwarded-for':'192.0.2.19','x-forwarded-for':'192.0.2.19'}}));
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,validSingle:true,sampleReflected:true,sampleContained:true,forwardedMatches:true});
});
test('wrong project, production, wrong alias, method and path rejected',async()=>{
 for(const patch of [{VERCEL_ENV:'production'},{VERCEL_TARGET_ENV:'production'},{VERCEL_PROJECT_ID:'wrong'},{VERCEL_GIT_COMMIT_REF:'main'}])assert.equal((await makeEdgeProof({...env,...patch})(new Request(origin+'/api/edge-proof'))).status,404);
 for(const r of [new Request(origin+'/api/edge-proof?x=1'),new Request('https://bitovastgoed.vercel.app/api/edge-proof'),new Request(origin+'/api/edge-proof',{method:'POST'})])assert.equal((await makeEdgeProof(env)(r)).status,404);
});
