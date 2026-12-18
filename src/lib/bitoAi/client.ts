// Browser transport. Only the existing CRM publishable key and current user
// access token are accepted here. No provider secret, service-role key,
// arbitrary endpoint, automatic retry or persistent conversation history.
export const MAX_INPUT_BYTES = 24000;
export const AI_MODES = ['concept', 'samenvatting', 'analyse'] as const;
export type BitoAiMode = typeof AI_MODES[number];
type BudgetWarning = 'paused' | 'disabled' | 'limit' | '80_percent' | '50_percent' | 'ok';
export type BitoAiStatus = {
  currency: 'USD'; unit: 'micros'; enabled: boolean; paused: boolean; paidGateOpen: boolean; warning: BudgetWarning;
  dayUsedMicros: number; monthUsedMicros: number; heldMicros: number;
  dayLimitMicros: number; monthLimitMicros: number; dayRequests: number; dayRequestLimit: number; openCount: number;
};
export type BitoAiCommand = {requestId: string; mode: BitoAiMode; text: string};
export type BitoAiResult = BitoAiCommand & {inputTokens: number; outputTokens: number; chargeMicros: number; reviewRequired: true};
export interface BitoAiClient {
  status(accessToken: string, signal?: AbortSignal): Promise<BitoAiStatus>;
  run(accessToken: string, command: BitoAiCommand): Promise<BitoAiResult>;
}
export class BitoAiClientError extends Error {
  readonly code: string;
  readonly outcomeUnknown: boolean;
  constructor(code: string, outcomeUnknown = false) {
    super(code); this.name = 'BitoAiClientError'; this.code=code; this.outcomeUnknown=outcomeUnknown;
  }
}
const safeCodes = new Set([
  'unauthorized','not_authorized','origin_not_allowed','invalid_request','payload_too_large','unsupported_media_type',
  'budget_denied','budget_limit','provider_unavailable','provider_unverified','disabled','configuration_invalid',
  'pricing_invalid','unavailable','budget_unavailable','accounting_unavailable','auth_unavailable',
  'provider_configuration_invalid','route_disabled','paid_disabled','method_not_allowed',
]);
// For an unrecognized or post-reservation failure, never presume zero cost.
const definitelyBeforeProvider = new Set([
  'unauthorized','not_authorized','origin_not_allowed','invalid_request','payload_too_large','unsupported_media_type',
  'budget_denied','budget_limit','disabled','configuration_invalid','pricing_invalid','auth_unavailable',
  'provider_configuration_invalid','route_disabled','paid_disabled','method_not_allowed',
]);
const nums = ['dayUsedMicros','monthUsedMicros','heldMicros','dayLimitMicros','monthLimitMicros','dayRequests','dayRequestLimit','openCount'] as const;
const warnings = new Set(['paused','disabled','limit','80_percent','50_percent','ok']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const jwt = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const safeInt = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
export const inputBytes = (text: string) => new TextEncoder().encode(text).length;
export function canRequest(status: BitoAiStatus | null): boolean {
  return !!status && status.enabled && !status.paused && status.paidGateOpen &&
    !['paused','disabled','limit'].includes(status.warning) &&
    status.dayUsedMicros < status.dayLimitMicros && status.monthUsedMicros < status.monthLimitMicros &&
    status.dayRequests < status.dayRequestLimit;
}
export function formatUsdMicros(micros: number): string {
  return new Intl.NumberFormat('nl-NL',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:6})
    .format(micros / 1000000);
}
function decodeStatus(value: unknown): BitoAiStatus {
  if (!isRecord(value) || !isRecord(value.status)) throw new BitoAiClientError('invalid_response');
  const r=value.status;
  if (r.currency!=='USD' || r.unit!=='micros' || typeof r.enabled!=='boolean' ||
      typeof r.paused!=='boolean' || typeof r.paidGateOpen!=='boolean' ||
      typeof r.warning!=='string' || !warnings.has(r.warning) || nums.some(k=>!safeInt(r[k]))) {
    throw new BitoAiClientError('invalid_response');
  }
  return {currency:'USD',unit:'micros',enabled:r.enabled,paused:r.paused,paidGateOpen:r.paidGateOpen,
    warning:r.warning as BudgetWarning,...Object.fromEntries(nums.map(k=>[k,r[k]]))} as BitoAiStatus;
}
function decodeResult(value: unknown, command: BitoAiCommand): BitoAiResult {
  if (!isRecord(value)||!isRecord(value.result)) throw new BitoAiClientError('invalid_response',true);
  const r=value.result;
  if (r.requestId!==command.requestId || r.mode!==command.mode || typeof r.text!=='string' || !r.text.trim() ||
      inputBytes(r.text)>131072 || r.reviewRequired!==true || !safeInt(r.inputTokens) ||
      !safeInt(r.outputTokens) || !safeInt(r.chargeMicros)) throw new BitoAiClientError('invalid_response',true);
  return {requestId:command.requestId,mode:command.mode,text:r.text,inputTokens:r.inputTokens,
    outputTokens:r.outputTokens,chargeMicros:r.chargeMicros,reviewRequired:true};
}
export function createBitoAiClient({supabaseUrl,publishableKey,fetchImpl=globalThis.fetch}: {
  supabaseUrl:string|undefined; publishableKey:string|undefined; fetchImpl?:typeof fetch;
}): BitoAiClient {
  async function send(accessToken:string, body:{action:'status'}|({action:'run'}&BitoAiCommand), signal?:AbortSignal):Promise<unknown> {
    const paid=body.action==='run';
    if (!supabaseUrl || !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(supabaseUrl) ||
        !publishableKey || !accessToken || accessToken.length>8192 || !jwt.test(accessToken)) {
      throw new BitoAiClientError('configuration_invalid');
    }
    const timeout=AbortSignal.timeout(paid?70000:18000);
    try {
      const response=await fetchImpl(supabaseUrl+'/functions/v1/bito-ai',{
        method:'POST',headers:{'Content-Type':'application/json',apikey:publishableKey,Authorization:'Bearer '+accessToken},
        body:JSON.stringify(body),credentials:'omit',cache:'no-store',redirect:'error',
        signal:signal?AbortSignal.any([signal,timeout]):timeout,
      });
      let data:unknown;
      try {data=await response.json();}
      catch {throw new BitoAiClientError('invalid_response',paid);}
      if (!response.ok) {
        const code=isRecord(data)&&typeof data.error==='string'&&safeCodes.has(data.error)?data.error:'unavailable';
        throw new BitoAiClientError(code,paid&&!definitelyBeforeProvider.has(code));
      }
      return data;
    } catch (error) {
      if (error instanceof BitoAiClientError) throw error;
      throw new BitoAiClientError('network_unavailable',paid);
    }
  }
  return {
    async status(accessToken,signal){return decodeStatus(await send(accessToken,{action:'status'},signal));},
    async run(accessToken,command){
      if (!uuid.test(command.requestId)||!AI_MODES.includes(command.mode)||!command.text.trim()||inputBytes(command.text)>MAX_INPUT_BYTES) {
        throw new BitoAiClientError('invalid_request');
      }
      return decodeResult(await send(accessToken,{action:'run',requestId:command.requestId,mode:command.mode,text:command.text}),command);
    },
  };
}

export function messageForError(error:unknown):string {
  const code=error instanceof BitoAiClientError?error.code:'unavailable';
  if (['route_disabled','paid_disabled','disabled','configuration_invalid','provider_configuration_invalid','pricing_invalid'].includes(code))
    return 'Bito AI is nog niet vrijgegeven voor deze omgeving.';
  if (['unauthorized','not_authorized','origin_not_allowed','auth_unavailable'].includes(code))
    return 'De beveiligde toegang kon niet worden bevestigd. Meld opnieuw aan of controleer je rechten.';
  if (['budget_denied','budget_limit'].includes(code))return 'De opdracht is geblokkeerd door de budgetbewaking.';
  if (['invalid_request','payload_too_large','unsupported_media_type'].includes(code))return 'Controleer je invoer en probeer pas daarna opnieuw.';
  return 'De opdracht of status kon niet worden bevestigd. Controleer de beschikbaarheid en kostenstatus.';
}
