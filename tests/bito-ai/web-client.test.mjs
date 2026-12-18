import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBitoAiClient,canRequest,inputBytes,formatUsdMicros} from '../../src/lib/bitoAi/client.ts';
const url='https://abcdefghijklmnopqrst.supabase.co',token='test.jwt.signature',key='test-publishable';
const status={currency:'USD',unit:'micros',enabled:true,paused:false,paidGateOpen:true,warning:'ok',
  dayUsedMicros:100,monthUsedMicros:200,heldMicros:0,dayLimitMicros:10000,monthLimitMicros:25000000,
  dayRequests:1,dayRequestLimit:4,openCount:0};
const command={requestId:'a4d5a5fd-38c8-4589-b6b0-1daf0a3ef242',mode:'concept',text:'Voorbeeld'};
const result={...command,text:'Concepttekst',inputTokens:100,outputTokens:20,chargeMicros:140,reviewRequired:true};
function client(body,http=200,extra={}) {
  const calls=[];
  const api=createBitoAiClient({supabaseUrl:url,publishableKey:key,fetchImpl:async (dest,init)=>{
    calls.push({dest,init});return new Response(JSON.stringify(body),{status:http,headers:{'Content-Type':'application/json'}});
  },...extra});
  return {api,calls};
}
test('status transport uses exact project route, only user token and public key, no storage/cookies/redirect',async()=>{
  const {api,calls}=client({status:{...status,extraneous:'hidden'}});
  assert.deepEqual(await api.status(token),status);
  assert.equal(calls.length,1);const {dest,init}=calls[0];
  assert.equal(dest,url+'/functions/v1/bito-ai');
  assert.equal(init.headers.Authorization,'Bearer '+token);
  assert.equal(init.headers.apikey,key);
  assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');assert.equal(init.redirect,'error');
  assert.deepEqual(JSON.parse(init.body),{action:'status'});
});
test('run sends fixed action and command and validates correlated review result',async()=>{
  const {api,calls}=client({result});
  assert.deepEqual(await api.run(token,command),result);
  assert.deepEqual(JSON.parse(calls[0].init.body),{action:'run',...command});
  assert.equal(calls.length,1);
});
test('host mismatch, non-JWT bearer and oversized input never reach network',async()=>{
  const bad=client({status},200,{supabaseUrl:url+'.evil.test'});
  await assert.rejects(bad.api.status(token),{code:'configuration_invalid'});assert.equal(bad.calls.length,0);
  const c=client({status});
  await assert.rejects(c.api.status('not-a-jwt'),{code:'configuration_invalid'});
  await assert.rejects(c.api.run(token,{...command,text:'é'.repeat(12001)}),{code:'invalid_request'});
  assert.equal(c.calls.length,0);
});
test('strict numeric/status decoding refuses malformed/unknown and never invents usage',async()=>{
  for(const override of [{currency:'EUR'},{monthUsedMicros:-1},{warning:'unexpected'},{heldMicros:'0'}]){
    const {api}=client({status:{...status,...override}});
    await assert.rejects(api.status(token),{code:'invalid_response'});
  }
});
test('mismatching run receipt is treated as unknown cost outcome',async()=>{
  const {api}=client({result:{...result,requestId:'00000000-0000-4000-8000-000000000001'}});
  await assert.rejects(api.run(token,command),{code:'invalid_response',outcomeUnknown:true});
});
test('paid denial known before provider; failed settlement and unknown error treated as ambiguous',async()=>{
  const denied=client({error:'budget_denied'},429);
  await assert.rejects(denied.api.run(token,command),{code:'budget_denied',outcomeUnknown:false});
  const failed=client({error:'accounting_unavailable'},503);
  await assert.rejects(failed.api.run(token,command),{code:'accounting_unavailable',outcomeUnknown:true});
  const unknown=client({error:'raw secret failure'},502);
  await assert.rejects(unknown.api.run(token,command),{code:'unavailable',outcomeUnknown:true});
  assert.equal(denied.calls.length,1);assert.equal(failed.calls.length,1);assert.equal(unknown.calls.length,1);
});
test('network failure is ambiguous for paid commands, no retry',async()=>{
  let calls=0;
  const api=createBitoAiClient({supabaseUrl:url,publishableKey:key,fetchImpl:async()=>{calls++;throw Error('private details');}});
  await assert.rejects(api.run(token,command),{code:'network_unavailable',outcomeUnknown:true});assert.equal(calls,1);
});
test('readiness requires both gates and remaining daily/monthly/request budget',()=>{
  assert.equal(canRequest(status),true);
  for(const override of [{enabled:false},{paused:true},{paidGateOpen:false},{dayUsedMicros:status.dayLimitMicros},
    {monthUsedMicros:status.monthLimitMicros},{dayRequests:status.dayRequestLimit},{warning:'limit'}])
    assert.equal(canRequest({...status,...override}),false);
  assert.equal(canRequest(null),false);
  assert.equal(inputBytes('é'),2);assert.match(formatUsdMicros(140),/0,00014/);
});
