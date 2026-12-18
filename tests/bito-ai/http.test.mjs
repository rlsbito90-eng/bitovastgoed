import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBitoAiHandler } from '../../supabase/functions/_shared/bito-ai/http.mjs';

const origin='https://bitovastgoed.vercel.app', url='https://abcdefghijklmnopqrst.supabase.co';
const token='fixture.jwt.signature', anon='fixture-anon', service='fixture-service', key='fixture-provider';
const actor='a4d5a5fd-38c8-4589-b6b0-1daf0a3ef242';
const requestId='c5432d22-4646-45f1-8300-b723cd0b6d84';
const command={action:'run',requestId,mode:'concept',text:'Stel een kort conceptbericht op.'};
const status={enabled:true,paused:false,warning:'ok',dayUsedMicros:100,monthUsedMicros:200,heldMicros:0,
  dayLimitMicros:50000,monthLimitMicros:100000,dayRequests:1,dayRequestLimit:4,openCount:0};
const policy={enabled:true,pricingVerified:true,policyVersion:3,model:'fixture-model',
  inputRateMicrosPerMillion:1000000,outputRateMicrosPerMillion:2000000,
  providerInputCeilingTokens:10000,maxOutputTokens:1000,maxInputBytes:1000,
  dailyLimitMicros:50000,monthlyLimitMicros:100000,dailyRequestLimit:4};
function make(options={}) {
  const events=[];
  const env={BITO_AI_ROUTE_ENABLED:'true',BITO_AI_PAID_ENABLED:'true',BITO_AI_EXPECTED_PROJECT_REF:'abcdefghijklmnopqrst',
    BITO_AI_ALLOWED_ORIGINS:origin,SUPABASE_URL:url,SUPABASE_ANON_KEY:anon,
    SUPABASE_SERVICE_ROLE_KEY:service,BITO_AI_OPENAI_API_KEY:key,...options.env};
  let check=0, providerCalls=0, reserves=0, settlements=0;
  const handler=createBitoAiHandler({
    getEnv:name=>{events.push(['env',name]);return env[name];},
    createClient:(base,apiKey,opts)=>{
      events.push(['client',apiKey]);
      assert.equal(base,url);
      assert.equal(opts.auth.persistSession,false);
      assert.equal(opts.auth.autoRefreshToken,false);
      if(apiKey===anon) {
        assert.equal(opts.global.headers.Authorization,'Bearer '+token);
        return {
          ...(options.chat?{from:(table)=>{
            assert.equal(table,'taken');events.push(['crm-read',table]);
            const query={select(fields,opts){assert.equal(fields,'titel,status');assert.equal(opts.count,'exact');return query;},is(){return query;},eq(k,v){assert.equal(k,'status');assert.equal(v,'open');return query;},limit(n){assert.equal(n,30);return Promise.resolve({data:[{titel:'Controleer koopovereenkomst',status:'open'}],count:1,error:null});}};
            return query;
          }}:{}),
          auth:{getUser:async jwt=>{
            events.push(['getUser']); assert.equal(jwt,token);
            if(options.authError) return {error:{message:'do not expose'}};
            return {data:{user:{id:actor,email:'test@invalid.example',email_confirmed_at:'2026-01-01',is_anonymous:false,
              ...options.user}}};
          }},
          rpc:async(name,args)=>{
            events.push(['authority',name,args]); assert.equal(name,'bito_ai_session_authorized');
            assert.deepEqual(args,{});
            check++;
            if(options.authorityError) return {error:{message:'do not expose'}};
            return {data:options.authority?.[check-1]??true};
          },
        };
      }
      assert.equal(apiKey,service);
      assert.equal(opts.global.headers,undefined);
      return {rpc:async(name,args)=>{
        events.push(['budget',name,args]);
        if(name==='bito_ai_budget_status')return {data:{...status,...options.status}};
        if(name==='bito_ai_budget_policy')return {data:{...policy,...options.policy}};
        if(name==='bito_ai_budget_reserve')return {data:options.reserves?.[reserves++]??options.reserve??true};
        if(name==='bito_ai_budget_settle')return {data:options.settlements?.[settlements++]??options.settle??true};
        if(name==='bito_ai_budget_uncertain')return {data:true};
        throw Error('unexpected RPC');
      }};
    },
    fetchImpl:async (destination,init)=>{
      events.push(['provider']);
      assert.equal(destination,'https://api.openai.com/v1/responses');
      assert.equal(init.headers.Authorization,'Bearer '+key);
      if(options.providerError)throw Error('provider private secret');
      const body=JSON.parse(init.body);
      assert.equal(body.model,policy.model);
      assert.equal(body.store,false);
      assert.deepEqual(body.tools,[]);
      const call=providerCalls++;
      let output='Concept.';
      if(options.chat){
        if(call===0){assert.match(body.input[0].content[0].text,/^BITO_CHAT_V3 /);output=JSON.stringify({queries:[{table:'taken',fields:['titel','status'],filters:[['status','eq','open']]}]});}
        else {assert.equal(call,1);const context=JSON.parse(body.input[0].content[0].text);assert.equal(context.evidence[0].rows[0].titel,'Controleer koopovereenkomst');assert.match(body.instructions,/Markdown/);output='### Openstaande taken\n- **Controleer koopovereenkomst**';if(options.secondProviderError)throw Error('private provider error');}
      } else assert.equal(body.input[0].content[0].text,command.text);
      return {ok:true,json:async()=>({status:'completed',service_tier:'default',model:policy.model,
        output:[{type:'message',role:'assistant',content:[{type:'output_text',text:output}]}],
        usage:{input_tokens:100,output_tokens:10}})};
    },
  });
  const invoke=(body=command,opts={})=>{
    const headers={'content-type':'application/json',authorization:'Bearer '+token,origin,...opts.headers};
    for(const k of Object.keys(headers))if(headers[k]===null)delete headers[k];
    const request=new Request('https://'+url.split('//')[1]+'/functions/v1/bito-ai'+(opts.query??''),
      {method:opts.method??'POST',headers,...((opts.method==='OPTIONS'||opts.method==='GET')?{}:{body:opts.raw??JSON.stringify(body)})});
    return handler(request);
  };
  return {handler,invoke,events};
}
const noPaid=events=>!events.some(e=>e[0]==='provider'||e[1]==='bito_ai_budget_reserve');
const noService=events=>!events.some(e=>e[0]==='client'&&e[1]===service);
const failure=async(response,code,status)=>{assert.equal(response.status,status);assert.deepEqual(await response.json(),{error:code});};

test('route closed by default, no client, secret or provider access',async()=>{
  const {invoke,events}=make({env:{BITO_AI_ROUTE_ENABLED:undefined}});
  await failure(await invoke(),'route_disabled',503);
  assert(!events.some(e=>e[0]==='client'||e[1]==='BITO_AI_OPENAI_API_KEY'));
});
test('exact CORS whitelist; hostile/null origin and credentials never accepted as CORS',async()=>{
  const {invoke,events}=make();
  for(const candidate of [origin+'.evil.example','null','https://bitovastgoed.vercel.app:444']) {
    const res=await invoke(command,{headers:{origin:candidate}});
    await failure(res,'origin_not_allowed',403);
    assert.equal(res.headers.get('access-control-allow-origin'),null);
  }
  const preflight=await invoke(command,{method:'OPTIONS'});
  assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),origin);
  assert.equal(preflight.headers.get('access-control-allow-credentials'),null);
  assert(!events.some(e=>e[0]==='client'));
});
test('invalid configured wildcard refuses all browser origins',async()=>{
  const {invoke,events}=make({env:{BITO_AI_ALLOWED_ORIGINS:'*'}});
  await failure(await invoke(),'origin_not_allowed',403);assert(noService(events));
});
test('only POST; query parameters and unsupported methods refused',async()=>{
  const {invoke,events}=make();
  await failure(await invoke(command,{method:'GET'}),'method_not_allowed',405);
  await failure(await invoke(command,{query:'?action=run'}),'invalid_request',400);
  assert(noService(events));
});
test('missing/malformed bearer rejected before privileged client',async()=>{
  for(const authorization of [null,'Bearer abc','Basic xxx','Bearer a.b.c, Bearer x.y.z']){
    const {invoke,events}=make();
    await failure(await invoke(command,{headers:{authorization}}),'unauthorized',401);assert(noService(events));
  }
});
test('target mismatch refuses before creating any client',async()=>{
  const {invoke,events}=make({env:{BITO_AI_EXPECTED_PROJECT_REF:'zzzzzzzzzzzzzzzzzzzz'}});
  await failure(await invoke(),'configuration_invalid',503);assert(!events.some(e=>e[0]==='client'));
});
test('unknown keys, native-provided actor, arbitrary operations, oversized text rejected',async()=>{
  for(const body of [{...command,userId:actor},{...command,model:'costly'}, {...command,mode:'delete'},
    {...command,text:'é'.repeat(12001)},{action:'status',recordId:actor},null,[]]){
    const {invoke,events}=make();await failure(await invoke(body),'invalid_request',400);
    assert(noService(events));
  }
});
test('request body size enforced on stream and content-length; malformed JSON sanitized',async()=>{
  const {invoke,events}=make();
  await failure(await invoke(command,{raw:'x'.repeat(65537)}),'payload_too_large',413);
  await failure(await invoke(command,{headers:{'content-length':'70000'}}),'payload_too_large',413);
  await failure(await invoke(command,{raw:'{"text":'}),'invalid_request',400);
  await failure(await invoke(command,{headers:{'content-type':'text/plain'}}),'unsupported_media_type',415);
  assert(noService(events));
});
test('Auth verification and confirmed non-anonymous user required',async()=>{
  for(const options of [{authError:true},{user:{is_anonymous:true}},{user:{email_confirmed_at:null}}]){
    const {invoke,events}=make(options);await failure(await invoke(),'unauthorized',401);assert(noService(events));
  }
});
test('database role/session denial or missing RPC fails closed',async()=>{
  for(const options of [{authority:[false]},{authorityError:true}]){
    const {invoke,events}=make(options);
    if(options.authorityError)await failure(await invoke(),'auth_unavailable',503);
    else await failure(await invoke(),'not_authorized',403);
    assert(noService(events));assert(noPaid(events));
  }
});
test('paid gate blocks run even with authenticated admin and active ledger',async()=>{
  const {invoke,events}=make({env:{BITO_AI_PAID_ENABLED:'false'}});
  await failure(await invoke(),'paid_disabled',503);assert(noService(events));assert(noPaid(events));
});
test('status safe readback works without provider key; only allowlisted accounting fields',async()=>{
  const {invoke,events}=make({env:{BITO_AI_PAID_ENABLED:'false',BITO_AI_OPENAI_API_KEY:undefined},
    status:{extra:'not exposed'}});
  const res=await invoke({action:'status'});
  assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store, private');
  assert.deepEqual(await res.json(),{status:{currency:'USD',unit:'micros',paidGateOpen:false,...status}});
  assert(!events.some(e=>e[1]==='BITO_AI_OPENAI_API_KEY'));assert(noPaid(events));
});
test('status malformed numeric usage fails closed',async()=>{
  const {invoke,events}=make({status:{dayUsedMicros:-1}});
  await failure(await invoke({action:'status'}),'budget_unavailable',503);assert(noPaid(events));
});
test('inactive ledger does not request provider key or reserve',async()=>{
  const {invoke,events}=make({policy:{enabled:false}});
  await failure(await invoke(),'disabled',503);
  assert(!events.some(e=>e[1]==='BITO_AI_OPENAI_API_KEY'));assert(noPaid(events));
});
test('session revoked between auth and reserve cannot reach paid processing',async()=>{
  const {invoke,events}=make({authority:[true,false]});
  await failure(await invoke(),'unauthorized',401);assert(noPaid(events));
});
test('reserve denied blocks provider; correct policy revision forwarded',async()=>{
  const {invoke,events}=make({reserve:false});
  await failure(await invoke(),'budget_denied',429);assert(!events.some(e=>e[0]==='provider'));
  const e=events.find(e=>e[1]==='bito_ai_budget_reserve');
  assert.equal(e[2].p_policy_version,3);assert.equal(e[2].p_user_id,actor);
});
test('successful run: valid session twice, then reservation, provider, settlement; no external CRM action',async()=>{
  const {invoke,events}=make();
  const res=await invoke();assert.equal(res.status,200);
  assert.deepEqual(await res.json(),{result:{requestId,mode:'concept',text:'Concept.',inputTokens:100,
    outputTokens:10,chargeMicros:120,reviewRequired:true}});
  const steps=events.filter(e=>['authority','budget','provider'].includes(e[0])).map(e=>e[0]==='budget'?e[1]:e[0]);
  assert.deepEqual(steps,['authority','bito_ai_budget_policy','authority','bito_ai_budget_reserve','provider','bito_ai_budget_settle']);
});
test('provider failure returns safe error and keeps reservation uncertain; no retry',async()=>{
  const {invoke,events}=make({providerError:true});
  await failure(await invoke(),'provider_unavailable',502);
  assert.equal(events.filter(x=>x[0]==='provider').length,1);
  assert(events.some(e=>e[1]==='bito_ai_budget_uncertain'));
});
test('settlement failure prevents result from reaching UI',async()=>{
  const {invoke,events}=make({settle:false});
  await failure(await invoke(),'accounting_unavailable',503);
  assert(events.some(e=>e[1]==='bito_ai_budget_settle'));
});
test('no browser origin can be used by a bearer client but still requires session and role',async()=>{
  const {invoke,events}=make({authority:[false]});
  const res=await invoke({action:'status'},{headers:{origin:null}});
  await failure(res,'not_authorized',403);assert(noService(events));
  assert.equal(res.headers.get('access-control-allow-origin'),null);
});

const chatCommand={...command,mode:'analyse',text:'BITO_CHAT_V3 '+JSON.stringify({question:'Welke taken staan open?',previous:[]})};
test('V3 runs two separately reserved and settled calls, only user-scoped CRM reads',async()=>{
 const {invoke,events}=make({chat:true});
 const response=await invoke(chatCommand);assert.equal(response.status,200);
 const {result}=await response.json();assert.equal(result.requestId,requestId);assert.equal(result.inputTokens,200);assert.equal(result.outputTokens,20);assert.equal(result.chargeMicros,240);assert.match(result.text,/Openstaande taken/);
 const ledger=events.filter(e=>e[0]==='budget'&&/reserve|settle/.test(e[1]));
 assert.equal(ledger.length,4);assert.equal(ledger[0][2].p_request_id,requestId);assert.equal(ledger[0][2].p_request_id,ledger[1][2].p_request_id);assert.notEqual(ledger[2][2].p_request_id,requestId);assert.equal(ledger[2][2].p_request_id,ledger[3][2].p_request_id);
 assert.equal(events.filter(e=>e[0]==='crm-read').length,1);assert.equal(events.filter(e=>e[0]==='provider').length,2);
});
test('V3 second reservation denied returns human readable CRM data and only first settled charge',async()=>{
 const {invoke,events}=make({chat:true,reserves:[true,false]});
 const response=await invoke(chatCommand);assert.equal(response.status,200);const {result}=await response.json();assert.equal(result.chargeMicros,120);assert.match(result.text,/budgetbewaking/);assert.match(result.text,/Controleer koopovereenkomst/);assert.doesNotMatch(result.text,/"source":/);assert.equal(events.filter(e=>e[0]==='provider').length,1);
});
test('V3 second provider uncertainty fails closed and never automatically retries',async()=>{
 const {invoke,events}=make({chat:true,secondProviderError:true});
 await failure(await invoke(chatCommand),'provider_unavailable',502);assert.equal(events.filter(e=>e[0]==='provider').length,2);assert.equal(events.filter(e=>e[1]==='bito_ai_budget_uncertain').length,1);
});
test('V3 failed second settlement never presents a settled response',async()=>{
 const {invoke,events}=make({chat:true,settlements:[true,false]});
 await failure(await invoke(chatCommand),'accounting_unavailable',503);assert.equal(events.filter(e=>e[0]==='provider').length,2);
});
