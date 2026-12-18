import {planner, renderPlan} from './lookup.mjs';
import {agentPlanner,gather,synthesisInput,synthesisInstructions,fallback} from './agent.mjs';

async function objectLookup(client, question) {
  const q=question.toLowerCase().replace(/[“”"'‘’?!.,:]/g,' ').replace(/\s+/g,' ').trim();
  if(!/\b(objecten|panden|aanbod|proposities|vastgoedobjecten|dossiers)\b/.test(q) ||
     !/\b(prioriteit|prioriteiten|prio|geprioriteerd|prioriteitsniveau)\b/.test(q) ||
     question.length>350 || /[\n{}]/.test(question)) return null;
  const levels=['hoog','normaal','laag'].filter((_,i)=>[/\b(hoog|hoge|hoogste)\b/,/\b(normaal|normale)\b/,/\b(laag|lage|laagste)\b/][i].test(q));
  const unknown=q.split(' ').filter(w=>!('welke wat zijn is hoeveel toon geef laat zien lijst overzicht maak met van mij me mijn onze ons de het een alle aan op hebben heeft staat staan in er voor dit dat die en of uit wil ik graag kun kan jij je zoeken vind zoek haal crm bito huidige actieve objecten panden aanbod proposities vastgoedobjecten dossiers commerciële commerciele prioriteit prioriteiten prio geprioriteerd prioriteitsniveau hoog hoge hoogste normaal normale laag lage laagste per gegroepeerd naar sorteer gerangschikt'.split(' ').includes(w)));
  if(unknown.length) return 'Ik kan deze combinatie van filters nog niet betrouwbaar toepassen. Vraag bijvoorbeeld “Welke objecten hebben hoge prioriteit?” of “Toon alle objecten per prioriteit”.';
  let query=client.from('objecten').select('objectnaam,adres,plaats,status,commerciele_prioriteit',{count:'exact'})
    .is('soft_deleted_at',null).or('is_archived.is.null,is_archived.eq.false').order('plaats').order('id');
  if(levels.length) query=query.in('commerciele_prioriteit',levels);
  const {data,error,count}=await query.range(0,499);
  if(error||!Array.isArray(data)||count!==data.length) return 'Het CRM kon geen volledige lijst ophalen. Probeer het opnieuw of kies één prioriteit.';
  const lines=['CRM · Niet-gearchiveerde objecten · '+data.length+' gevonden'];
  for(const level of levels.length?levels:['hoog','normaal','laag','overig']){
    const rows=data.filter(r=>level==='overig'?!['hoog','normaal','laag'].includes(r.commerciele_prioriteit):r.commerciele_prioriteit===level);
    if(!rows.length&&level==='overig')continue;
    lines.push('',level.toUpperCase()+' ('+rows.length+')');
    for(const r of rows) lines.push('• '+[r.adres||r.objectnaam||'Naam ontbreekt',r.plaats].filter(Boolean).join(', ')+' — '+String(r.status||'status onbekend').replaceAll('_',' '));
  }
  return lines.join('\n');
}
import { BitoAiError, executeBitoAi, validateConfig } from './service.mjs';
import { createBitoAiBudget } from './budget.mjs';
import { createOpenAiProvider } from './openai.mjs';
import { parseBearer, verifyCrmAdmin } from './authority.mjs';

const MAX_BODY_BYTES = 65536;
const MAX_INPUT_BYTES = 24000;
const STATUS_NUMBERS = ['dayUsedMicros','monthUsedMicros','heldMicros','dayLimitMicros','monthLimitMicros',
  'dayRequests','dayRequestLimit','openCount'];
const WARNINGS = new Set(['paused','disabled','limit','80_percent','50_percent','ok']);
const ERRORS = Object.freeze({
  unauthorized:401, not_authorized:403, origin_not_allowed:403, method_not_allowed:405,
  invalid_request:400, payload_too_large:413, unsupported_media_type:415,
  budget_denied:429, budget_limit:429, provider_unavailable:502, provider_unverified:502,
  disabled:503, configuration_invalid:503, pricing_invalid:503, unavailable:503,
  budget_unavailable:503, accounting_unavailable:503, auth_unavailable:503,
  provider_configuration_invalid:503, route_disabled:503, paid_disabled:503,
});
const ERROR_SET = new Set(Object.keys(ERRORS));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function allowOrigins(raw) {
  if (typeof raw !== 'string') return new Set();
  try {
    const parts = raw.split(',').map(x=>x.trim()).filter(Boolean);
    if (!parts.length || parts.length > 10 || parts.some(part=>{
      const u = new URL(part);
      return u.protocol !== 'https:' || u.origin !== part || u.username || u.password;
    })) return new Set();
    return new Set(parts);
  } catch { return new Set(); }
}

function target(getEnv) {
  const expected = getEnv('BITO_AI_EXPECTED_PROJECT_REF');
  const url = getEnv('SUPABASE_URL');
  if (typeof expected !== 'string' || !/^[a-z0-9]{20}$/.test(expected) ||
      url !== 'https://' + expected + '.supabase.co') throw new BitoAiError('configuration_invalid');
  return url;
}

function credentials(getEnv, keyName) {
  const value = getEnv(keyName);
  if (typeof value !== 'string' || !value.trim() || value !== value.trim()) throw new BitoAiError('configuration_invalid');
  return value;
}

function safeFetch(origin, fetchImpl, timeoutMs = 8000) {
  return (input, init = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.origin !== origin || url.username || url.password) throw new BitoAiError('configuration_invalid');
    const signal = init.signal ?? (input instanceof Request ? input.signal : undefined);
    const cap = AbortSignal.timeout(timeoutMs);
    return fetchImpl(input, { ...init, redirect: 'error',
      signal: signal ? AbortSignal.any([signal, cap]) : cap });
  };
}

function newClient(createClient, url, key, fetchImpl, token = null) {
  return createClient(url, key, {
    auth: { persistSession:false, autoRefreshToken:false, detectSessionInUrl:false },
    global: { fetch: safeFetch(url, fetchImpl), ...(token ? { headers:{ Authorization:'Bearer ' + token } } : {}) },
  });
}

async function parseBody(request) {
  if (!/^application\/json(?:\s*;.*)?$/i.test(request.headers.get('content-type') ?? '')) {
    throw new BitoAiError('unsupported_media_type');
  }
  const length = request.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_BODY_BYTES)) {
    throw new BitoAiError('payload_too_large');
  }
  if (!request.body) throw new BitoAiError('invalid_request');
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8',{fatal:true});
  let bytes = 0, text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        void reader.cancel().catch(()=>{});
        throw new BitoAiError('payload_too_large');
      }
      text += decoder.decode(value,{stream:true});
    }
    text += decoder.decode();
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof BitoAiError) throw error;
    throw new BitoAiError('invalid_request');
  } finally { reader.releaseLock(); }
}

function validInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BitoAiError('invalid_request');
  const keys = Object.keys(body);
  if (body.action === 'status' && keys.length === 1) return { action:'status' };
  if (body.action !== 'run' || keys.length !== 4 ||
      keys.some(k=>!['action','requestId','mode','text'].includes(k)) ||
      typeof body.requestId !== 'string' || !UUID.test(body.requestId) ||
      !['concept','samenvatting','analyse'].includes(body.mode) ||
      typeof body.text !== 'string' || !body.text.trim() ||
      new TextEncoder().encode(body.text).length > MAX_INPUT_BYTES) throw new BitoAiError('invalid_request');
  return { action:'run', requestId:body.requestId, mode:body.mode, text:body.text };
}

function statusView(raw, paidGateOpen) {
  if (typeof raw?.enabled !== 'boolean' || typeof raw.paused !== 'boolean' || !WARNINGS.has(raw.warning) ||
      STATUS_NUMBERS.some(k=>!Number.isSafeInteger(raw[k]) || raw[k] < 0)) throw new BitoAiError('budget_unavailable');
  return { currency:'USD', unit:'micros', enabled:raw.enabled,
    paused:raw.paused, paidGateOpen, warning:raw.warning,
    ...Object.fromEntries(STATUS_NUMBERS.map(k=>[k,raw[k]])) };
}

// No deployment/activation is made by importing this module. The only caller
// identities come from a verified per-request Auth session.
export function createBitoAiHandler({ getEnv, createClient, fetchImpl = globalThis.fetch }) {
  if (typeof getEnv !== 'function' || typeof createClient !== 'function' || typeof fetchImpl !== 'function') {
    throw new BitoAiError('configuration_invalid');
  }
  return async request => {
    const origin = request.headers.get('origin');
    const origins = allowOrigins(getEnv('BITO_AI_ALLOWED_ORIGINS'));
    const allowed = origin !== null && origins.has(origin);
    const headers = { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store, private',
      'Vary':'Origin', 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
      ...(allowed ? {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
        'Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type'} : {}) };
    const reply = (status, data) => new Response(JSON.stringify(data),{status,headers});
    const fail = code => reply(ERRORS[code] ?? 503,{ error:code });
    try {
      if (origin !== null && !allowed) return fail('origin_not_allowed');
      if (request.method === 'OPTIONS') return allowed ? new Response(null,{status:204,headers}) : fail('origin_not_allowed');
      if (request.method !== 'POST') return fail('method_not_allowed');
      if (getEnv('BITO_AI_ROUTE_ENABLED') !== 'true') return fail('route_disabled');
      // Query parameters are not part of this contract and must never carry tokens/content.
      if (new URL(request.url).search) return fail('invalid_request');
      const token = parseBearer(request.headers.get('authorization'));
      const input = validInput(await parseBody(request));
      const url = target(getEnv);
      const anonKey = credentials(getEnv,'SUPABASE_ANON_KEY');
      const userClient = newClient(createClient,url,anonKey,fetchImpl,token);
      const actor = await verifyCrmAdmin(userClient,token);

      const paidGateOpen = getEnv('BITO_AI_PAID_ENABLED') === 'true';
      if (input.action === 'run' && !paidGateOpen) return fail('paid_disabled');

      // Never create a privileged client until the user/session/role check succeeds.
      const serviceKey = credentials(getEnv,'SUPABASE_SERVICE_ROLE_KEY');
      if (serviceKey === anonKey || serviceKey === token) return fail('configuration_invalid');
      const serviceClient = newClient(createClient,url,serviceKey,fetchImpl);
      const budget = createBitoAiBudget(serviceClient);
      if (input.action === 'status') return reply(200,{ status:statusView(await budget.status(),paidGateOpen) });
      const config = await budget.getPolicy();
      validateConfig(config);
      const agent=input.text.startsWith('BITO_CHAT_V3 ');
      const chat=agent||input.text.startsWith('BITO_CHAT_V2 ');
      const message=chat?JSON.parse(input.text.slice('BITO_CHAT_V2 '.length)):null;
      if(chat&&(typeof message?.question!=='string'||!message.question.trim()||!Array.isArray(message.previous)||message.previous.length>8||message.previous.some(p=>typeof p!=='string')))return fail('invalid_request');
      const lookup=chat?(message.previous.length===0&&/^welke objecten hebben (?:de )?(?:prioriteit ["'“]?(hoog|normaal|laag)["'”]?|(hoge|normale|lage) prioriteit)\??$/i.test(message.question)?await objectLookup(userClient,message.question):null):await objectLookup(userClient,input.text);
      if(lookup!==null) return reply(200,{result:{requestId:input.requestId,mode:input.mode,text:lookup,inputTokens:0,outputTokens:0,chargeMicros:0,reviewRequired:true}});
      const provider = createOpenAiProvider({apiKey:credentials(getEnv,'BITO_AI_OPENAI_API_KEY'),fetchImpl});
      const {action:_, ...command} = input;
      // Recheck the same session/role immediately before the paid reserve/execute
      // path. Rejection or unavailable authority never reaches provider.generate.
      const result = await executeBitoAi({ credential:token, request:command }, {
        config,budget,provider:chat?{generate:args=>provider.generate({...args,instructions:agent?agentPlanner():planner()})}:provider,authorize:async credential=>{
          if (credential !== token) return null;
          const current = await verifyCrmAdmin(userClient,token);
          return current.userId === actor.userId ? current : null;
        },
      });
      if(chat){
        const current=await verifyCrmAdmin(userClient,token);
        if(current.userId!==actor.userId)return fail('unauthorized');
        if(!agent){result.text=await renderPlan(userClient,result.text);}
        else {
          const selected=await gather(userClient,result.text);
          if(selected.answer){result.text=selected.answer;}
          else {
            const evidence=selected.evidence;
            const sourceText=synthesisInput(JSON.stringify({question:message.question,previous:message.previous}),evidence,config.maxInputBytes);
            result.text=fallback(evidence);
            if(sourceText&&evidence.some(e=>!e.error)){
              const current=await verifyCrmAdmin(userClient,token);
              if(current.userId!==actor.userId)return fail('unauthorized');
              try {
                const answer=await executeBitoAi({credential:token,request:{requestId:crypto.randomUUID(),mode:command.mode,text:sourceText}},{
                  config,budget,provider:{generate:args=>provider.generate({...args,instructions:synthesisInstructions()})},
                  authorize:async credential=>{
                    if(credential!==token)return null;
                    const renewed=await verifyCrmAdmin(userClient,token);
                    return renewed.userId===actor.userId?renewed:null;
                  }
                });
                result.text=answer.text; result.inputTokens+=answer.inputTokens; result.outputTokens+=answer.outputTokens; result.chargeMicros+=answer.chargeMicros;
              } catch(error) {
                // Only a confirmed reserve denial proves the second call did not
                // run. Any other error may leave a hold: return the normal error
                // contract so the UI does not report a misleading settled answer.
                if(!(error instanceof BitoAiError)||error.code!=='budget_denied')throw error;
                result.text='Het aanvullende antwoord is door de budgetbewaking geblokkeerd. Hieronder staan de opgehaalde CRM-gegevens.\n\n'+result.text;
              }
            }
          }
        }
      }
      return reply(200,{ result });
    } catch (error) {
      // Only fixed codes leave this layer, no raw provider/DB errors or secrets.
      const code = error instanceof BitoAiError && ERROR_SET.has(error.code) ? error.code : 'unavailable';
      return fail(code);
    }
  };
}

