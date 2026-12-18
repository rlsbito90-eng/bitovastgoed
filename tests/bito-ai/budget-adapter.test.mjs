import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBitoAiBudget } from '../../supabase/functions/_shared/bito-ai/budget.mjs';
import { executeBitoAi } from '../../supabase/functions/_shared/bito-ai/service.mjs';

const userId = 'c5432d22-4646-45f1-8300-b723cd0b6d84';
const requestId = 'a4d5a5fd-38c8-4589-b6b0-1daf0a3ef242';
function fake(responses) {
  const calls = [];
  const adapter = createBitoAiBudget({ rpc: async (name, args) => {
    calls.push({ name, args });
    return responses[name] ?? { data: true, error: null };
  } });
  return { calls, adapter };
}
test('RPC adapter sends only allowlisted accounting metadata, not content or caps', async () => {
  const { calls, adapter } = fake({});
  assert.equal(await adapter.reserve({ userId, requestId, mode:'concept', model:'model', policyVersion:3, amountMicros:10,
    dailyLimitMicros:999999999, text:'secret text' }), true);
  assert.deepEqual(calls, [{ name:'bito_ai_budget_reserve', args:{
    p_user_id:userId,p_request_id:requestId,p_mode:'concept',p_model:'model',p_policy_version:3,p_reservation_micros:10
  }}]);
});
test('boolean denial remains a denial; malformed or failed RPC is not success', async () => {
  for (const result of [{ data:'true' }, {data:null}, {data:true,error:{message:'confidential'}}]) {
    const {adapter} = fake({ bito_ai_budget_reserve:result });
    await assert.rejects(adapter.reserve({}), {code:'budget_unavailable'});
  }
  const {adapter} = fake({bito_ai_budget_reserve:{data:false}});
  assert.equal(await adapter.reserve({}),false);
});
test('known usage and uncertainty have separate minimal RPC arguments', async () => {
  const {calls,adapter}=fake({});
  await adapter.settle({userId,requestId,model:'model',inputTokens:10,outputTokens:20,chargeMicros:50,text:'not logged'});
  await adapter.uncertain({userId,requestId,reason:'provider_uncertain',text:'not logged'});
  assert.deepEqual(calls,[{name:'bito_ai_budget_settle',args:{
    p_user_id:userId,p_request_id:requestId,p_model:'model',p_input_tokens:10,p_output_tokens:20,p_charge_micros:50}},
    {name:'bito_ai_budget_uncertain',args:{p_user_id:userId,p_request_id:requestId,p_reason:'provider_uncertain'}}]);
});
test('uncertainty write must commit; a false RPC result is not confirmation',async()=>{
  const {adapter}=fake({bito_ai_budget_uncertain:{data:false}});
  await assert.rejects(adapter.uncertain({}),{code:'budget_unavailable'});
});
test('policy and status require object results; null/malformed fail closed',async()=>{
  const {adapter}=fake({bito_ai_budget_policy:{data:{enabled:false}},bito_ai_budget_status:{data:{paused:true}}});
  assert.deepEqual(await adapter.getPolicy(),{enabled:false}); assert.deepEqual(await adapter.status(),{paused:true});
  const bad=fake({bito_ai_budget_policy:{data:[]}}).adapter;
  await assert.rejects(bad.getPolicy(),{code:'budget_unavailable'});
});
test('integration: canonical policy revision and reservation reach RPC before provider, actual cost settles', async () => {
  const policy={enabled:true,pricingVerified:true,policyVersion:3,model:'model',inputRateMicrosPerMillion:1000000,
    outputRateMicrosPerMillion:2000000,providerInputCeilingTokens:10000,maxOutputTokens:1000,maxInputBytes:1000,
    dailyLimitMicros:50000,monthlyLimitMicros:100000,dailyRequestLimit:4};
  const {adapter,calls}=fake({bito_ai_budget_policy:{data:policy}});
  const config=await adapter.getPolicy();
  const result=await executeBitoAi({credential:'test-only',request:{requestId,mode:'analyse',text:'Analyseer expliciete invoer.'}},
    {config,authorize:async()=>({userId,isAdmin:true}),budget:adapter,provider:{generate:async()=>{
      assert.equal(calls.at(-1).name,'bito_ai_budget_reserve');
      assert.equal(calls.at(-1).args.p_policy_version,3);
      return {model:'model',text:'Concept',inputTokens:100,outputTokens:10};
    }}});
  assert.equal(result.chargeMicros,120);
  assert.equal(calls.at(-1).name,'bito_ai_budget_settle');
});
