import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {makeInternalProofFetch} from './proof-route.mjs';
import {INTERNAL_DB_PORTS} from '../portal-server/production-internal-db.mjs';
const now=Date.parse('2026-12-08T00:00:00Z'),host='closed-proof-example.vercel.app',token='a'.repeat(64),origin='https://'+host;
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_PROJECT_ID:'prj_QMx7ArR38iYAz1WApdqKYqWBOzkn',VERCEL_URL:host,BITO_CONNECT_INTERNAL_PROOF_ENABLED:'true',BITO_CONNECT_INTERNAL_ENABLED:'false',BITO_CONNECT_PRODUCTION_ENABLED:'false',BITO_CONNECT_INTERNAL_PROOF_EXPIRES_MS:String(now+60000),BITO_CONNECT_INTERNAL_PROOF_TOKEN_SHA256:createHash('sha256').update(token,'utf8').digest('hex')};
const request=(kind,patch={},url=origin+'/api/proof',method='POST',body)=>new Request(url,{method,headers:{'x-bito-proof-token':token,'x-bito-proof-kind':kind,...patch},...(body===undefined?{}:{body})});
test('all seven proof responses expose only fixed booleans and no configuration',async()=>{
 let calls=0;
 const handle=makeInternalProofFetch(env,async(_e,kind,o)=>{calls++;assert.equal(o.now,now);return {ok:true,kind,readOnly:true,identityVerified:true,negativeSessionVerified:kind==='account',unexpected:'DO NOT RETURN'}},()=>now);
 for(const kind of INTERNAL_DB_PORTS){const r=await handle(request(kind));assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'private, no-store, max-age=0');assert.deepEqual(await r.json(),{ok:true,kind,readOnly:true,identityVerified:true,negativeSessionVerified:kind==='account'});}
 assert.equal(calls,7);
});
test('closed, wrong project, expired, wrong origin, wrong token, unexpected method and request body never reach proof',async()=>{
 let calls=0;const prove=async()=>{calls++;throw Error('must not call')};
 for(const patch of [{VERCEL_ENV:'production'},{VERCEL_PROJECT_ID:'prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh'},{BITO_CONNECT_PRODUCTION_ENABLED:'true'},{BITO_CONNECT_INTERNAL_ENABLED:'true'},{BITO_CONNECT_INTERNAL_PROOF_ENABLED:'false'},{BITO_CONNECT_INTERNAL_PROOF_EXPIRES_MS:String(now)},{BITO_CONNECT_INTERNAL_PROOF_EXPIRES_MS:String(now+900001)}]){
  assert.equal((await makeInternalProofFetch({...env,...patch},prove,()=>now)(request('account'))).status,404);
 }
 const h=makeInternalProofFetch(env,prove,()=>now);
 for(const r of [request('account',{'x-bito-proof-token':'b'.repeat(64)}),request('account',{origin:'https://example.invalid'}),request('unknown'),request('account',{},origin+'/api/proof?x=1'),request('account',{},origin+'/api/proof','GET'),request('account',{},origin+'/api/proof','POST','{}'),request('account',{},'https://other.example.invalid/api/proof')])assert.ok([403,404].includes((await h(r)).status));
 assert.equal(calls,0);
});
test('unexpected probe result or exception fails closed',async()=>{
 for(const prove of [async()=>({ok:true,kind:'account',identityVerified:true,readOnly:true,negativeSessionVerified:false}),async()=>{throw Error('private data')}]){const r=await makeInternalProofFetch(env,prove,()=>now)(request('account'));assert.equal(r.status,503);assert.deepEqual(await r.json(),{ok:false});}
});
