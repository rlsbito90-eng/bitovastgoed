import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {makeClosedProofFetch} from './proof-route.mjs';
const token='a'.repeat(64),origin='https://synthetic-proof.vercel.app',env={VERCEL_URL:'synthetic-proof.vercel.app',BITO_CONNECT_PRODUCTION_PROOF_TOKEN_SHA256:createHash('sha256').update(token).digest('hex')};
const req=(url=origin+'/api/proof',opt={})=>new Request(url,{method:'POST',headers:{'x-bito-proof-token':token,'x-bito-proof-kind':'activation'},...opt});
test('rejects every unauthorized host, method, body, origin, token, and role before calling proof',async()=>{
 let count=0;const f=makeClosedProofFetch(env,async()=>{count++;throw Error('must never execute');});
 const cases=[req('https://connect.bitovastgoed.nl/api/proof'),req(origin+'/api/proof?kind=activation'),req(origin+'/other'),req(origin+'/api/proof',{method:'GET'}),req(origin+'/api/proof',{body:'x'}),req(origin+'/api/proof',{headers:{'x-bito-proof-token':token,'x-bito-proof-kind':'activation',Origin:'https://other.invalid'}}),req(origin+'/api/proof',{headers:{'x-bito-proof-token':'b'.repeat(64),'x-bito-proof-kind':'activation'}}),req(origin+'/api/proof',{headers:{'x-bito-proof-token':token,'x-bito-proof-kind':'account'}})];
 for(const request of cases){const r=await f(request);assert.ok([403,404].includes(r.status));assert.deepEqual(await r.json(),{ok:false});assert.match(r.headers.get('cache-control'),/no-store/);}
 assert.equal(count,0);
});
test('exact positive projection; no secrets or unreviewed fields returned',async()=>{
 const f=makeClosedProofFetch(env,async(e,k)=>({ok:true,kind:k,identityVerified:true,readOnly:true,closedGateVerified:true,negativeSessionVerified:false,extra:'fake secret'}));
 const r=await f(req());assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,kind:'activation',identityVerified:true,readOnly:true,closedGateVerified:true,negativeSessionVerified:false});
});
test('rejects wrong proof result, open gate and thrown exception without details',async()=>{
 for(const impl of [async()=>({ok:true,kind:'activation',identityVerified:true,readOnly:true,closedGateVerified:false,negativeSessionVerified:false}),async()=>{throw Error('private fake secret');}]){
  const r=await makeClosedProofFetch(env,impl)(req());assert.equal(r.status,503);assert.deepEqual(await r.json(),{ok:false});
 }
});
test('valid route without production proof approval is closed',async()=>{
 const r=await makeClosedProofFetch(env)(req());assert.equal(r.status,503);assert.deepEqual(await r.json(),{ok:false});
});
