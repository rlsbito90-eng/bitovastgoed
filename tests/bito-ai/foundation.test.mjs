import { test } from 'node:test';
import assert from 'node:assert/strict';
import { executeBitoAi, usdMicrosForTokens } from '../../supabase/functions/_shared/bito-ai/service.mjs';
import { createOpenAiProvider } from '../../supabase/functions/_shared/bito-ai/openai.mjs';

const userId = 'c5432d22-4646-45f1-8300-b723cd0b6d84';
const requestId = 'a4d5a5fd-38c8-4589-b6b0-1daf0a3ef242';
const request = { requestId, mode: 'concept', text: 'Schrijf een korte zakelijke bevestiging.' };
const input = { credential: 'unit-test-only', request };
const config = {
  enabled: true, pricingVerified: true, policyVersion: 1, model: 'unit-test-model',
  inputRateMicrosPerMillion: 1000000, outputRateMicrosPerMillion: 2000000,
  providerInputCeilingTokens: 10000, maxOutputTokens: 1000, maxInputBytes: 500,
  dailyLimitMicros: 50000, monthlyLimitMicros: 25000000, dailyRequestLimit: 5,
};
// Test doubles are process-local. No database or paid API is ever accessed.
function dependencies() {
  const events = [];
  const deps = {
    config: { ...config },
    authorize: async () => ({ userId, isAdmin: true }),
    budget: {
      reserve: async entry => { events.push(['reserve', entry]); return true; },
      settle: async entry => { events.push(['settle', entry]); return true; },
      uncertain: async entry => { events.push(['uncertain', entry]); return true; },
    },
    provider: { generate: async entry => {
      events.push(['generate', entry]);
      return { model: config.model, text: 'Concept voor beoordeling.', inputTokens: 100, outputTokens: 10 };
    }},
  };
  return { deps, events };
}
const rejectsWith = (promise, code) => assert.rejects(promise, { name: 'BitoAiError', code });

test('rounds USD micros upward and rejects invalid usage', () => {
  assert.equal(usdMicrosForTokens(1, 0, 1, 1), 1);
  assert.equal(usdMicrosForTokens(100, 10, 1000000, 2000000), 120);
  assert.throws(() => usdMicrosForTokens(-1, 1, 1, 1), { code: 'pricing_invalid' });
});
test('authenticate and require admin before anything paid', async () => {
  const { deps, events } = dependencies();
  deps.authorize = async () => ({ userId, isAdmin: false });
  await rejectsWith(executeBitoAi(input, deps), 'unauthorized');
  assert.deepEqual(events, []);
});
test('missing config fails closed', async () => {
  const { deps, events } = dependencies();
  deps.config = undefined;
  await rejectsWith(executeBitoAi(input, deps), 'disabled');
  assert.deepEqual(events, []);
});
test('unverified pricing refuses paid work', async () => {
  const { deps, events } = dependencies();
  deps.config.pricingVerified = false;
  await rejectsWith(executeBitoAi(input, deps), 'configuration_invalid');
  assert.deepEqual(events, []);
});
test('reserve worst case before provider and settle usage before exposing answer', async () => {
  const { deps, events } = dependencies();
  const result = await executeBitoAi(input, deps);
  assert.deepEqual(events.map(x => x[0]), ['reserve', 'generate', 'settle']);
  assert.equal(events[0][1].amountMicros, 12000);
  assert.equal(events[2][1].chargeMicros, 120);
  assert.equal(result.chargeMicros, 120);
  assert.equal(result.reviewRequired, true);
  assert(!JSON.stringify(events[0]).includes(request.text));
  assert(!JSON.stringify(events[2]).includes(result.text));
});
test('server fixes mode and model; client cannot override them or inject actor', async () => {
  for (const extra of [{ model: 'expensive' }, { userId }, { mode: 'delete' }, { requestId: 'bad' }]) {
    const { deps, events } = dependencies();
    await rejectsWith(executeBitoAi({ ...input, request: { ...request, ...extra } }, deps), 'invalid_request');
    assert.deepEqual(events, []);
  }
});
test('input size is UTF-8 bytes, not JS character count', async () => {
  const { deps, events } = dependencies();
  await rejectsWith(executeBitoAi({ ...input, request: { ...request, text: 'é'.repeat(251) } }, deps), 'invalid_request');
  assert.deepEqual(events, []);
});
test('budget below worst case denies before provider or reservation', async () => {
  const { deps, events } = dependencies();
  deps.config.dailyLimitMicros = 11999;
  await rejectsWith(executeBitoAi(input, deps), 'budget_limit');
  assert.deepEqual(events, []);
});
test('budget store denial (including duplicate/limit) refuses provider', async () => {
  const { deps, events } = dependencies();
  deps.budget.reserve = async () => false;
  await rejectsWith(executeBitoAi(input, deps), 'budget_denied');
  assert.deepEqual(events, []);
});
test('budget store unavailable refuses provider', async () => {
  const { deps, events } = dependencies();
  deps.budget.reserve = async () => { throw Error('private db detail'); };
  await rejectsWith(executeBitoAi(input, deps), 'budget_unavailable');
  assert.deepEqual(events, []);
});
test('provider timeout retains reservation, no retry and no sensitive error', async () => {
  const { deps, events } = dependencies();
  deps.provider.generate = async () => { events.push(['generate']); throw Error('private provider details'); };
  await rejectsWith(executeBitoAi(input, deps), 'provider_unavailable');
  assert.deepEqual(events.map(x => x[0]), ['reserve', 'generate', 'uncertain']);
  assert.equal(events[2][1].reason, 'provider_uncertain');
});
test('usage above reserved ceiling or model mismatch is uncertain rather than released', async () => {
  for (const override of [{ inputTokens: 10001 }, { outputTokens: 1001 }, { model: 'different' }, { inputTokens: undefined }]) {
    const { deps, events } = dependencies();
    deps.provider.generate = async () => ({ model: config.model, text: 'Concept', inputTokens: 10, outputTokens: 10, ...override });
    await rejectsWith(executeBitoAi(input, deps), 'provider_unverified');
    assert.deepEqual(events.map(x => x[0]), ['reserve', 'uncertain']);
  }
});
test('uncommitted settlement does not expose a successful response', async () => {
  const { deps } = dependencies();
  deps.budget.settle = async () => false;
  await rejectsWith(executeBitoAi(input, deps), 'accounting_unavailable');
});
test('OpenAI adapter uses fixed destination, store=false and no tools', async () => {
  let calls = 0;
  const provider = createOpenAiProvider({ apiKey: 'unit-test-key', fetchImpl: async (url, init) => {
    calls++;
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(init.redirect, 'error');
    const body = JSON.parse(init.body);
    assert.equal(body.store, false);
    assert.equal(body.service_tier, 'default');
    assert.equal(body.max_output_tokens, 1000);
    assert.equal(body.tool_choice, 'none');
    assert.deepEqual(body.tools, []);
    assert.deepEqual(body.input[0].content, [{ type: 'input_text', text: request.text }]);
    return { ok: true, json: async () => ({
      status: 'completed', service_tier: 'default', model: config.model, output: [
        { type: 'reasoning' },
        { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Concept' }] },
      ], usage: { input_tokens: 100, output_tokens: 10 },
    }) };
  } });
  assert.equal(calls, 0);
  assert.equal((await provider.generate({ model: config.model, maxOutputTokens: 1000, instructions: 'test', text: request.text })).text, 'Concept');
  assert.equal(calls, 1);
});
test('OpenAI adapter refuses non-completed, tool and refusal responses', async () => {
  for (const body of [
    { status: 'incomplete', output: [] },
    { status: 'completed', service_tier: 'default', output: [{ type: 'function_call' }] },
    { status: 'completed', service_tier: 'default', output: [{ type: 'message', role: 'assistant', content: [{ type: 'refusal', refusal: 'Nee' }] }] },
    { status: 'completed', service_tier: 'priority', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Concept' }] }] },
  ]) {
    const p = createOpenAiProvider({ apiKey: 'unit-test-key', fetchImpl: async () => ({ ok: true, json: async () => body }) });
    await rejectsWith(p.generate({ model: config.model, maxOutputTokens: 1000, instructions: 'test', text: request.text }), 'provider_response_invalid');
  }
});
