// Server-only adapter for the private Bito AI ledger. Construct with a server
// Supabase client, never with a browser/native client or a caller-provided URL.
import { BitoAiError } from './service.mjs';

export function createBitoAiBudget(client) {
  if (typeof client?.rpc !== 'function') throw new BitoAiError('budget_unavailable');
  async function rpc(name, args) {
    try {
      const result = await client.rpc(name, args);
      if (result?.error || result?.data == null) throw new Error('RPC failed');
      return result.data;
    } catch { throw new BitoAiError('budget_unavailable'); }
  }
  async function booleanRpc(name, args) {
    const value = await rpc(name, args);
    if (typeof value !== 'boolean') throw new BitoAiError('budget_unavailable');
    return value;
  }
  async function objectRpc(name) {
    const value = await rpc(name, {});
    if (typeof value !== 'object' || Array.isArray(value)) throw new BitoAiError('budget_unavailable');
    return value;
  }
  return Object.freeze({
    async getPolicy() { return objectRpc('bito_ai_budget_policy'); },
    async status() { return objectRpc('bito_ai_budget_status'); },
    async reserve(entry) {
      // The database is the authority for rates, caps and revision. Deliberately
      // do not forward client-supplied (or service-side cached) day/month limits.
      return booleanRpc('bito_ai_budget_reserve', {
        p_user_id: entry.userId,
        p_request_id: entry.requestId,
        p_mode: entry.mode,
        p_model: entry.model,
        p_policy_version: entry.policyVersion,
        p_reservation_micros: entry.amountMicros,
      });
    },
    async settle(entry) {
      return booleanRpc('bito_ai_budget_settle', {
        p_user_id: entry.userId,
        p_request_id: entry.requestId,
        p_model: entry.model,
        p_input_tokens: entry.inputTokens,
        p_output_tokens: entry.outputTokens,
        p_charge_micros: entry.chargeMicros,
      });
    },
    async uncertain(entry) {
      const committed = await booleanRpc('bito_ai_budget_uncertain', {
        p_user_id: entry.userId,
        p_request_id: entry.requestId,
        p_reason: entry.reason,
      });
      if (!committed) throw new BitoAiError('budget_unavailable');
      return true;
    },
  });
}
