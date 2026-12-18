// Server-only OpenAI Responses adapter; no API call is made upon import.
import { BitoAiError } from './service.mjs';

export function createOpenAiProvider({ apiKey, fetchImpl = globalThis.fetch, timeoutMs = 25000 }) {
  if (typeof apiKey !== 'string' || !apiKey.trim() || typeof fetchImpl !== 'function' ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) {
    throw new BitoAiError('provider_configuration_invalid');
  }
  return Object.freeze({
    async generate({ model, maxOutputTokens, instructions, text }) {
      // Fixed official destination; no user-supplied URL, model or tools.
      // No raw provider error/body logging, no automatic fallback or retries.
      const res = await fetchImpl('https://api.openai.com/v1/responses', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          instructions,
          input: [{ role: 'user', content: [{ type: 'input_text', text }] }],
          max_output_tokens: maxOutputTokens,
          truncation: 'disabled',
          store: false,
          service_tier: 'default',
          tools: [],
          tool_choice: 'none',
          stream: false,
        }),
      });
      if (!res.ok) throw new BitoAiError('provider_http_error');
      const body = await res.json();
      if (body?.status !== 'completed' || body?.service_tier !== 'default' || !Array.isArray(body.output) ||
          body.output.some(item => item?.type !== 'message' && item?.type !== 'reasoning')) {
        throw new BitoAiError('provider_response_invalid');
      }
      const parts = body.output.filter(item => item.type === 'message');
      if (parts.some(item => item.role !== 'assistant' || !Array.isArray(item.content) ||
          item.content.some(part => part?.type !== 'output_text' || typeof part.text !== 'string'))) {
        throw new BitoAiError('provider_response_invalid');
      }
      const answer = parts.flatMap(item => item.content.map(part => part.text)).join('\n').trim();
      if (!answer) throw new BitoAiError('provider_response_invalid');
      return { model: body.model, text: answer,
        inputTokens: body.usage?.input_tokens, outputTokens: body.usage?.output_tokens };
    },
  });
}
