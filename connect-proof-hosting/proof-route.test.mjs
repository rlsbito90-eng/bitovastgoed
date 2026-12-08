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

test('empty POST body stream is accepted but payload and declared length fail closed',async()=>{
 let count=0;const f=makeClosedProofFetch(env,async(e,k)=>{count++;return {ok:true,kind:k,identityVerified:true,readOnly:true,closedGateVerified:true,negativeSessionVerified:false};});
 const empty=new ReadableStream({start(controller){controller.close();}});
 const r=await f(req(origin+'/api/proof',{body:empty,duplex:'half'}));assert.equal(r.status,200);assert.equal(r.headers.get('x-bito-proof-result'),'pass');
 const s=await f(req(origin+'/api/proof',{body:''}));assert.equal(s.status,200);assert.equal(count,2);
 const bad=new ReadableStream({start(controller){controller.enqueue(new Uint8Array([1]));controller.close();}});
 const d=await f(req(origin+'/api/proof',{body:bad,duplex:'half'}));assert.equal(d.status,404);assert.equal(d.headers.get('x-bito-proof-result'),'body');assert.equal(count,2);
});
test('diagnostic denial categories are fixed and empty unauthorized POST does not require body inspection',async()=>{
 const missing=makeClosedProofFetch({},async()=>{throw Error('must not connect');});
 const r=await missing(req());assert.equal(r.headers.get('x-bito-proof-result'),'host-config');
 const f=makeClosedProofFetch(env,async()=>{throw Error('must not connect');});
 const q=await f(req(origin+'/api/proof',{headers:{'x-bito-proof-kind':'activation'},body:''}));assert.equal(q.status,403);assert.equal(q.headers.get('x-bito-proof-result'),'token');
 const wrong=await f(req('https://connect.bitovastgoed.nl/api/proof'));assert.equal(wrong.headers.get('x-bito-proof-result'),'request-target');
});
