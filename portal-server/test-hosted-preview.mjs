import assert from 'node:assert/strict';
import test from 'node:test';
import {rootCertificates} from 'node:tls';
import {assertHostedPreviewIdentity,readHostedPreviewEnv,makeHostedClientKey,makeHostedPreviewFetch,HOSTED_HTTP_KINDS,HOSTED_MAX_BYTES} from './hosted-preview.mjs';
const sha='a'.repeat(40),project='prj_syntheticConnectPreview',origin='https://connect-fixture.vercel.app';
const inventory=Object.fromEntries(HOSTED_HTTP_KINDS.map(k=>[k,{role:'bito_portal_'+k.replace(/[A-Z]/g,x=>'_'+x.toLowerCase())}]));
const raw={crmPublishableKey:'sb_publishable_crm_fixture',externalPublishableKey:'sb_publishable_external_fixture',externalSecret:'sb_secret_external_fixture',crmCA:rootCertificates[0],externalCA:rootCertificates[0],passwords:Object.fromEntries(HOSTED_HTTP_KINDS.map((k,i)=>[k,(i+1).toString(16).padStart(64,'0')]))};
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_PROJECT_ID:project,VERCEL_URL:'connect-fixture.vercel.app',VERCEL_PROJECT_PRODUCTION_URL:'connect-prod-fixture.vercel.app',VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:'feat/investeerdersportal-fundering',VERCEL_GIT_COMMIT_SHA:sha,BITO_CONNECT_EXPECTED_COMMIT:sha,BITO_CONNECT_VERCEL_PROJECT_ID:project,BITO_CONNECT_HOSTING_ENABLED:'true',BITO_CONNECT_INGRESS_HMAC_KEY:'c'.repeat(64),BITO_CONNECT_STAGING_CONFIG:JSON.stringify(raw),BITO_CONNECT_CRM_PREVIEW_ORIGIN:'https://crm-fixture.vercel.app'};
const req=(path='/api/portal/account/status',init={})=>new Request(origin+path,{method:'POST',headers:{Origin:origin,'x-vercel-deployment-url':new URL(origin).host,'x-vercel-forwarded-for':'192.0.2.1',...init.headers},...Object.fromEntries(Object.entries(init).filter(([k])=>k!=='headers'))});
test('exact preview, project, branch and commit; no existing CRM or production deployment',()=>{
 assert.equal(assertHostedPreviewIdentity(env),origin);
 for(const patch of [{VERCEL_ENV:'production'},{VERCEL_TARGET_ENV:'production'},{VERCEL_PROJECT_ID:'prj_otherProject1234'},{VERCEL_URL:'bitovastgoed.vercel.app'},{VERCEL_PROJECT_ID:'prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh',BITO_CONNECT_VERCEL_PROJECT_ID:'prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh'},{VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)},{VERCEL_GIT_COMMIT_REF:'main'},{VERCEL_GIT_REPO_OWNER:'other'},{VERCEL_URL:env.VERCEL_PROJECT_PRODUCTION_URL}])assert.throws(()=>assertHostedPreviewIdentity({...env,...patch}));
});
test('all 17 distinct transport configurations use only the approved pair; session separate',()=>{
 const {config,configs}=readHostedPreviewEnv(env,inventory);
 assert.equal(Object.keys(configs).length,17);
 assert.equal(config.crm.projectRef,'omdxaxicsolspjzbsjfb');
 assert.equal(config.external.projectRef,'qjidjzhqftohhfuqlsbj');
 assert.equal(configs.session.host,'db.qjidjzhqftohhfuqlsbj.supabase.co');
 assert.equal(configs.offer.host,'db.omdxaxicsolspjzbsjfb.supabase.co');
 assert.equal(new Set(Object.values(configs).map(c=>c.password)).size,17);
 for(const patch of [{passwords:{...raw.passwords,status:raw.passwords.live}},{passwords:{}},{crmCA:'fake'},{externalSecret:'sb_publishable_not_secret'},{crmPublishableKey:raw.externalPublishableKey},{dsn:'postgresql://unsafe'}])assert.throws(()=>readHostedPreviewEnv({...env,BITO_CONNECT_STAGING_CONFIG:JSON.stringify({...raw,...patch})},inventory));
});
test('ingress keys ignore untrusted forwarded headers and deny invalid platform header',async()=>{
 const key=makeHostedClientKey(origin,env.BITO_CONNECT_INGRESS_HMAC_KEY);
 const one=await key(req()),two=await key(req(undefined,{headers:{'x-forwarded-for':'198.51.100.2'}}));
 assert.match(one,/^[a-f0-9]{64}$/);assert.equal(one,two);
 assert.notEqual(one,await key(req(undefined,{headers:{'x-vercel-forwarded-for':'192.0.2.2'}})));
 assert.equal(await key(req(undefined,{headers:{'x-vercel-forwarded-for':'192.0.2.1, 198.51.100.1'}})),null);
 assert.equal(await key(req(undefined,{headers:{'x-vercel-deployment-url':'other.vercel.app'}})),null);
});
test('disabled, unrelated route, wrong origin or missing ingress cannot initialize a client',async()=>{
 let constructed=0;const deps={inventory,createDbs:()=>{constructed++;return {dbs:{}};},compose:()=>async()=>new Response('safe')};
 const closed=makeHostedPreviewFetch({...deps,env:{...env,BITO_CONNECT_HOSTING_ENABLED:'false'}});
 assert.equal((await closed(req())).status,503);
 const handler=makeHostedPreviewFetch({...deps,env});
 assert.equal((await handler(req('/api/internal/connect/accounts'))).status,404);
 assert.equal((await handler(req(undefined,{method:'GET'}))).status,405);
 assert.equal((await handler(req(undefined,{headers:{Origin:'https://other.invalid'}}))).status,403);
 assert.equal((await handler(req(undefined,{headers:{'x-vercel-forwarded-for':''}}))).status,403);
 assert.equal(constructed,0);
 assert.equal(await (await handler(req())).text(),'safe');assert.equal(constructed,1);
});
test('hosted response limits never serve a truncated or oversized binary',async()=>{
 const make=body=>makeHostedPreviewFetch({env,inventory,createDbs:()=>({dbs:{}}),compose:()=>async()=>body});
 assert.equal((await make(new Response(new Uint8Array(HOSTED_MAX_BYTES+1)))(req())).status,413);
 assert.equal((await make(new Response('short',{headers:{'Content-Length':'10'}}))(req())).status,503);
 const good=await make(new Response(new Uint8Array([1,2,3])))(req());
 assert.equal(good.status,200);assert.equal(good.headers.get('Content-Length'),'3');assert.equal(good.headers.get('Cache-Control'),'private, no-store');
});

test('split credentials are equivalent to legacy bundle and cannot mix or omit fields',()=>{
 const split={...env};delete split.BITO_CONNECT_STAGING_CONFIG;
 Object.assign(split,{BITO_CONNECT_CRM_PUBLISHABLE_KEY:raw.crmPublishableKey,BITO_CONNECT_EXTERNAL_PUBLISHABLE_KEY:raw.externalPublishableKey,BITO_CONNECT_EXTERNAL_SECRET:raw.externalSecret,BITO_CONNECT_CRM_CA:raw.crmCA,BITO_CONNECT_EXTERNAL_CA:raw.externalCA,BITO_CONNECT_PORT_PASSWORDS:JSON.stringify(raw.passwords)});
 assert.deepEqual(readHostedPreviewEnv(split,inventory),readHostedPreviewEnv(env,inventory));
 for(const k of ['BITO_CONNECT_CRM_PUBLISHABLE_KEY','BITO_CONNECT_EXTERNAL_PUBLISHABLE_KEY','BITO_CONNECT_EXTERNAL_SECRET','BITO_CONNECT_CRM_CA','BITO_CONNECT_EXTERNAL_CA','BITO_CONNECT_PORT_PASSWORDS']){
  const missing={...split};delete missing[k];assert.throws(()=>readHostedPreviewEnv(missing,inventory));
 }
 assert.throws(()=>readHostedPreviewEnv({...split,BITO_CONNECT_STAGING_CONFIG:env.BITO_CONNECT_STAGING_CONFIG},inventory));
 assert.throws(()=>readHostedPreviewEnv({...split,BITO_CONNECT_PORT_PASSWORDS:'{}'},inventory));
 assert.throws(()=>readHostedPreviewEnv({...split,BITO_CONNECT_EXTERNAL_SECRET:'sb_publishable_wrong'},inventory));
});

test('optional shared session pooler is restricted to fixed project refs, region, role and port',async()=>{
 const {validateFreshStagingDb,validateFreshHttpDbConfigs,freshStagingPortInventory}=await import('./fresh-staging-db.mjs');
 const pooler={BITO_CONNECT_CRM_POOLER_HOST:'aws-0-eu-north-1.pooler.supabase.com',BITO_CONNECT_EXTERNAL_POOLER_HOST:'aws-1-eu-north-1.pooler.supabase.com'};
 const {configs}=readHostedPreviewEnv({...env,...pooler},freshStagingPortInventory());
 validateFreshHttpDbConfigs(configs);
 assert.equal(configs.session.user,'bito_portal_external_session.qjidjzhqftohhfuqlsbj');
 assert.equal(configs.offer.user,'bito_portal_offer_reader.omdxaxicsolspjzbsjfb');
 assert.equal(configs.offer.port,5432);
 for(const patch of [{BITO_CONNECT_EXTERNAL_POOLER_HOST:undefined},{BITO_CONNECT_CRM_POOLER_HOST:'evil.example.com'},{BITO_CONNECT_CRM_POOLER_HOST:'aws-0-eu-west-1.pooler.supabase.com'},{BITO_CONNECT_CRM_POOLER_HOST:'aws-0-eu-north-1.pooler.supabase.com:6543'}])assert.throws(()=>readHostedPreviewEnv({...env,...pooler,...patch},freshStagingPortInventory()));
 for(const patch of [{user:'postgres.omdxaxicsolspjzbsjfb'},{user:'bito_portal_offer_reader.qjidjzhqftohhfuqlsbj'},{port:6543},{projectRef:'otherprojectfixturex'},{host:'example.com'}])assert.throws(()=>validateFreshStagingDb('offer',{...configs.offer,...patch}));
 assert.throws(()=>validateFreshHttpDbConfigs({...configs,offer:{...configs.offer,host:pooler.BITO_CONNECT_EXTERNAL_POOLER_HOST}}));
});

test('connection probe only runs pair, with both app flags explicitly closed and no CRM origin',async()=>{
 const {makeHostedConnectionProbe}=await import('./hosted-preview.mjs');
 const pooler={BITO_CONNECT_CRM_POOLER_HOST:'aws-1-eu-north-1.pooler.supabase.com',BITO_CONNECT_EXTERNAL_POOLER_HOST:'aws-1-eu-north-1.pooler.supabase.com'};
 const probeEnv={...env,...pooler,BITO_CONNECT_HOSTING_ENABLED:'false',BITO_CONNECT_BROWSER_AUTH_ENABLED:'false',BITO_CONNECT_CONNECTION_PROBE_ENABLED:'true'};
 delete probeEnv.BITO_CONNECT_CRM_PREVIEW_ORIGIN;
 let opens=[],closes=[];
 const make=(vars,failKind)=>makeHostedConnectionProbe({env:vars,inventory,createDb:(k,cfg)=>{opens.push(k);assert.match(cfg.user,/^bito_portal_[a-z_]+\.[a-z0-9]{20}$/);return {async probeConnection(){if(k===failKind)throw Error('secret must not leak');},async close(){closes.push(k);}};}});
 const request=new Request(origin+'/api/portal/connection-check');
 for(const patch of [{BITO_CONNECT_CONNECTION_PROBE_ENABLED:'false'},{BITO_CONNECT_BROWSER_AUTH_ENABLED:'true'},{BITO_CONNECT_HOSTING_ENABLED:'true'},{VERCEL_ENV:'production'},{BITO_CONNECT_CRM_POOLER_HOST:undefined}]){
  assert.equal((await make({...probeEnv,...patch})(request)).status,503);
 }
 assert.equal((await make(probeEnv)(new Request(origin+'/api/portal/connection-check',{method:'POST'}))).status,405);
 assert.equal(opens.length,0);
 const good=await make(probeEnv)(request);
 assert.equal(good.status,200);assert.deepEqual(await good.json(),{ok:true,results:{status:'verified',session:'verified'}});
 assert.deepEqual(opens,['status','session']);assert.deepEqual(closes,opens);
 const bad=await make(probeEnv,'session')(request);assert.equal(bad.status,503);assert.deepEqual(await bad.json(),{ok:false,results:{status:'verified',session:'failed'}});
});

test('isolated CRM deployment allows only the 14 internal paths and never external routes',async()=>{
 const {assertHostedCrmPreviewIdentity,readHostedCrmEnv,readHostedCrmBrowserConfig,makeHostedCrmFetch,HOSTED_INTERNAL_PATHS,HOSTED_EXTERNAL_PATHS}=await import('./hosted-preview.mjs');
 const id='prj_syntheticCrmPreview123',crm='https://crm-fixture.vercel.app';
 const admin={...env,VERCEL_PROJECT_ID:id,VERCEL_URL:'crm-fixture.vercel.app',BITO_CONNECT_CRM_VERCEL_PROJECT_ID:id,
  BITO_CONNECT_HOSTING_ENABLED:'false',BITO_CONNECT_BROWSER_AUTH_ENABLED:'false',BITO_CONNECT_CRM_HOSTING_ENABLED:'true',
  BITO_CONNECT_PORTAL_PREVIEW_ORIGIN:origin};
 delete admin.BITO_CONNECT_VERCEL_PROJECT_ID;
 delete admin.BITO_CONNECT_CRM_PREVIEW_ORIGIN;
 assert.equal(assertHostedCrmPreviewIdentity(admin),crm);
 const {config}=readHostedCrmEnv(admin,inventory);assert.deepEqual(config.origins,{portal:origin,seller:origin,crm});
 for(const patch of [{VERCEL_ENV:'production'},{VERCEL_PROJECT_ID:'prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh',BITO_CONNECT_CRM_VERCEL_PROJECT_ID:'prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh'},{VERCEL_PROJECT_ID:'prj_c1Y9znOjf4LXIJlig25Kzpugs445',BITO_CONNECT_CRM_VERCEL_PROJECT_ID:'prj_c1Y9znOjf4LXIJlig25Kzpugs445'},{BITO_CONNECT_HOSTING_ENABLED:'true'},{BITO_CONNECT_BROWSER_AUTH_ENABLED:'true'},{BITO_CONNECT_VERCEL_PROJECT_ID:project},{BITO_CONNECT_PORTAL_PREVIEW_ORIGIN:crm},{BITO_CONNECT_PORTAL_PREVIEW_ORIGIN:'https://bitovastgoed.vercel.app'}])assert.throws(()=>readHostedCrmEnv({...admin,...patch},inventory));
 assert.equal(readHostedCrmBrowserConfig(admin,inventory),null);
 const browser=readHostedCrmBrowserConfig({...admin,BITO_CONNECT_CRM_BROWSER_ENABLED:'true',BITO_CONNECT_CRM_FIXTURE_OBJECT_ID:'00000000-0000-4000-8000-000000000001'},inventory);
 assert.deepEqual(Object.keys(browser).sort(),['fixtureObjectId','publishableKey','url']);
 assert.equal(browser.publishableKey,raw.crmPublishableKey);
 let opens=0;const deps={env:admin,inventory,createDbs:()=>{opens++;return {dbs:{}};},compose:(c,db,key)=>async r=>{assert.equal(c.origins.crm,crm);assert.match(await key(r),/^[a-f0-9]{64}$/);return new Response('ok');}};
 const request=(path,patch={})=>new Request(crm+path,{method:'POST',headers:{Origin:crm,'x-vercel-deployment-url':'crm-fixture.vercel.app','x-vercel-forwarded-for':'192.0.2.1',Authorization:'Bearer a.b.c',...patch.headers},...Object.fromEntries(Object.entries(patch).filter(([k])=>k!=='headers'))});
 const handler=makeHostedCrmFetch(deps);
 assert.equal((await makeHostedCrmFetch({...deps,env:{...admin,BITO_CONNECT_CRM_HOSTING_ENABLED:'false'}})(request(HOSTED_INTERNAL_PATHS[0]))).status,503);
 for(const path of HOSTED_EXTERNAL_PATHS)assert.equal((await handler(request(path))).status,404);
 assert.equal((await handler(request(HOSTED_INTERNAL_PATHS[0]+'?x=1'))).status,404);
 assert.equal((await handler(request(HOSTED_INTERNAL_PATHS[0],{headers:{Origin:origin}}))).status,403);
 assert.equal((await handler(request(HOSTED_INTERNAL_PATHS[0],{headers:{Authorization:''}}))).status,401);
 assert.equal((await handler(request(HOSTED_INTERNAL_PATHS[0],{method:'GET'}))).status,405);
 assert.equal(opens,0);
 assert.equal(HOSTED_INTERNAL_PATHS.length,14);
 for(const path of HOSTED_INTERNAL_PATHS)assert.equal((await handler(request(path))).status,200);
 assert.equal(opens,1);
});

test('hosted connection preflight tests all HTTP ports exactly once in fixed groups, never workers',async()=>{
 const {makeHostedConnectionProbe}=await import('./hosted-preview.mjs');
 const pooler={BITO_CONNECT_CRM_POOLER_HOST:'aws-1-eu-north-1.pooler.supabase.com',BITO_CONNECT_EXTERNAL_POOLER_HOST:'aws-1-eu-north-1.pooler.supabase.com'};
 const probeEnv={...env,...pooler,BITO_CONNECT_HOSTING_ENABLED:'false',BITO_CONNECT_BROWSER_AUTH_ENABLED:'false',BITO_CONNECT_CONNECTION_PROBE_ENABLED:'true'};
 const opened=[],closed=[];
 const handler=makeHostedConnectionProbe({env:probeEnv,inventory,createDb:(k)=>{opened.push(k);return {async probeConnection(){},async close(){closed.push(k);}}}});
 const url=origin+'/api/portal/connection-check';
 for(const query of ['?group=media','?group=access&group=admin','?x=1','?group=__proto__','?group=','?group=accountNotifications'])assert.equal((await handler(new Request(url+query))).status,405);
 assert.equal(opened.length,0);
 for(const group of ['baseline','access','legal','admin','workspace']){
  const r=await handler(new Request(url+'?group='+group));assert.equal(r.status,200);assert.equal((await r.json()).ok,true);
 }
 assert.deepEqual([...opened].sort(),[...HOSTED_HTTP_KINDS].sort());assert.equal(opened.length,17);assert.deepEqual(closed,opened);
});

test('hosted CRM acceptance restricts subject, duration, commands and exact synthetic object',async()=>{
 const {makeHostedCrmFetch,readCrmAcceptanceScope}=await import('./hosted-preview.mjs');
 const id='prj_yqF0AaRVQoEIFSI5ggpds58pEkyM',crm='https://crm-fixture.vercel.app',now=Date.now(),objectId='b1700000-0000-4000-8000-000000000001';
 const admin={...env,VERCEL_PROJECT_ID:id,VERCEL_URL:'crm-fixture.vercel.app',BITO_CONNECT_CRM_VERCEL_PROJECT_ID:id,BITO_CONNECT_HOSTING_ENABLED:'false',BITO_CONNECT_BROWSER_AUTH_ENABLED:'false',BITO_CONNECT_CRM_HOSTING_ENABLED:'true',BITO_CONNECT_PORTAL_PREVIEW_ORIGIN:origin,BITO_CONNECT_CRM_ACCEPTANCE_ENABLED:'true',BITO_CONNECT_CRM_ACCEPTANCE_SUBJECT:'b1700000-0000-4000-8000-000000000002',BITO_CONNECT_EXTERNAL_ACCEPTANCE_SUBJECT:'b1700000-0000-4000-8000-000000000003',BITO_CONNECT_CRM_FIXTURE_OBJECT_ID:objectId,BITO_CONNECT_CRM_ACCEPTANCE_EXPIRES:new Date(now+3600000).toISOString()};
 delete admin.BITO_CONNECT_VERCEL_PROJECT_ID;
 let opens=0,verified=0,executed=0;
 const deps={env:admin,inventory,now:()=>now,createDbs:()=>{opens++;return {dbs:{}};},createAcceptanceVerifier:(_c,_d,s)=>async t=>{verified++;assert.equal(s.objectId,objectId);return t==='a.b.c';},compose:()=>async r=>{executed++;return new Response(JSON.stringify(await r.json()));}};
 const request=(path,body,token='a.b.c')=>new Request(crm+'/api/internal/connect/'+path,{method:'POST',headers:{Origin:crm,'x-vercel-deployment-url':'crm-fixture.vercel.app','x-vercel-forwarded-for':'192.0.2.1',Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 for(const patch of [{BITO_CONNECT_CRM_ACCEPTANCE_ENABLED:'false'},{BITO_CONNECT_CRM_ACCEPTANCE_EXPIRES:new Date(now-1).toISOString()},{BITO_CONNECT_CRM_ACCEPTANCE_EXPIRES:new Date(now+86400001).toISOString()},{BITO_CONNECT_CRM_ACCEPTANCE_SUBJECT:undefined}])assert.throws(()=>readCrmAcceptanceScope({...admin,...patch},now));
 const handler=makeHostedCrmFetch(deps);
 for(const [path,body] of [['platform-activering',{actie:'lezen'}],['accounts',{actie:'status'}],['accounts',{actie:'lezen',cursor:'abc'}],['publicatie',{actie:'publiceren',objectId}],['publicatie',{actie:'aanmaken',objectId:'b1700000-0000-4000-8000-000000000009'}],['publicatie',{actie:'lezen',objectId,extra:true}]])assert.equal((await handler(request(path,body))).status,403);
 assert.equal(opens,0);
 assert.equal((await handler(request('accounts',{actie:'lezen',cursor:null},'x.y.z'))).status,401);
 assert.equal(executed,0);
 for(const body of [{actie:'lezen',objectId},{actie:'aanmaken',objectId}]){const r=await handler(request('publicatie',body));assert.equal(r.status,200);assert.deepEqual(await r.json(),body);}
 assert.equal((await handler(request('accounts',{actie:'lezen',cursor:null}))).status,200);
 assert.equal(opens,1);assert.equal(verified,4);assert.equal(executed,3);
 const editConceptId='b1700000-0000-4000-8000-000000000004';
 const inhoud={titel:'Fictieve acceptatiepropositie',regio:'Testregio',vastgoedtype:'Bedrijfsruimte',samenvatting:'Uitsluitend fictieve testgegevens.',vraagprijs:500000,jaarhuur:40000,oppervlakte:250,verhuursituatie:null,strategie:null};
 const wijzigingen={niveau:'besloten',inhoud,teaser:null,relatieMachtigingen:[],accountMachtigingen:[]};
 const edit={actie:'opslaan',objectId,id:editConceptId,expectedRevision:0,wijzigingen};
 assert.equal((await handler(request('publicatie',edit))).status,403);
 assert.throws(()=>readCrmAcceptanceScope({...admin,BITO_CONNECT_CRM_ACCEPTANCE_EDIT_CONCEPT_ID:'invalid'},now));
 const editHandler=makeHostedCrmFetch({...deps,env:{...admin,BITO_CONNECT_CRM_ACCEPTANCE_EDIT_CONCEPT_ID:editConceptId}});
 for(const bad of [{...edit,id:objectId},{...edit,objectId:editConceptId},{...edit,expectedRevision:1},{...edit,actie:'publiceren'},{...edit,wijzigingen:{...wijzigingen,niveau:'openbaar'}},{...edit,wijzigingen:{...wijzigingen,accountMachtigingen:[editConceptId]}},{...edit,wijzigingen:{...wijzigingen,relatieMachtigingen:[editConceptId]}},{...edit,wijzigingen:{...wijzigingen,inhoud:{...inhoud,vraagprijs:1}}},{...edit,wijzigingen:{...wijzigingen,teaser:{titel:'test'}}},{...edit,extra:true}]){
  assert.equal((await editHandler(request('publicatie',bad))).status,403);
 }
 assert.equal(opens,1);assert.equal(executed,3);
 assert.equal((await editHandler(request('publicatie',edit,'x.y.z'))).status,401);
 const saved=await editHandler(request('publicatie',edit));assert.equal(saved.status,200);assert.deepEqual(await saved.json(),edit);
 assert.equal(executed,4);
 // The request starts inside the window, but authentication consumes the final interval.
 let clock=now;
 const deadline=now+3600000;
 const expiring=makeHostedCrmFetch({...deps,now:()=>clock,createAcceptanceVerifier:()=>async()=>{clock=deadline-1000;return true;},compose:()=>async()=>{executed++;return new Response('unexpected dispatch');}});
 assert.equal((await expiring(request('accounts',{actie:'lezen',cursor:null}))).status,503);
 clock=deadline;
 assert.equal((await expiring(request('accounts',{actie:'lezen',cursor:null}))).status,503);
 assert.equal(executed,4);
});

test('invalid secret diagnostic reports only the contract, never the submitted value',()=>{
 const fixture='synthetic-wrong-secret-never-log-this';
 assert.throws(()=>readHostedPreviewEnv({...env,BITO_CONNECT_STAGING_CONFIG:JSON.stringify({...raw,externalSecret:fixture})},inventory),e=>e.message==='Connect hosted preview configuration rejected: external-secret-key-format'&&!e.message.includes(fixture));
});


test('actual external preview only admits bounded fixture account status; other commands fail closed',async()=>{
 const {readExternalAcceptanceScope,readHostedExternalBrowserConfig}=await import('./hosted-preview.mjs');
 const id='prj_c1Y9znOjf4LXIJlig25Kzpugs445',subject='b1700000-0000-4000-8000-000000000003',now=Date.now();
 const actual={...env,VERCEL_PROJECT_ID:id,BITO_CONNECT_VERCEL_PROJECT_ID:id,BITO_CONNECT_EXTERNAL_ACCEPTANCE_ENABLED:'true',BITO_CONNECT_EXTERNAL_ACCEPTANCE_SUBJECT:subject,BITO_CONNECT_EXTERNAL_ACCEPTANCE_EXPIRES:new Date(now+3600000).toISOString()};
 assert.deepEqual(readExternalAcceptanceScope(actual,now),{subject,expires:now+3600000});
 const browser=readHostedExternalBrowserConfig(actual,inventory);
 assert.deepEqual(browser,{url:'https://qjidjzhqftohhfuqlsbj.supabase.co',publishableKey:raw.externalPublishableKey});
 let opened=0,executed=0,verified=0;
 const deps={env:actual,inventory,now:()=>now,createDbs:()=>{opened++;return {dbs:{}};},compose:()=>async()=>{executed++;return new Response('ok');},createAcceptanceVerifier:(_c,_d,s)=>async t=>{verified++;assert.equal(s.subject,subject);return t==='a.b.c';}};
 const call=(path='/api/portal/account/status',token='a.b.c',body)=>req(path,{headers:{Authorization:'Bearer '+token},...(body===undefined?{}:{body})});
 for(const patch of [{BITO_CONNECT_EXTERNAL_ACCEPTANCE_ENABLED:'false'},{BITO_CONNECT_EXTERNAL_ACCEPTANCE_SUBJECT:'invalid'},{BITO_CONNECT_EXTERNAL_ACCEPTANCE_EXPIRES:new Date(now-1).toISOString()},{BITO_CONNECT_EXTERNAL_ACCEPTANCE_EXPIRES:new Date(now+86400001).toISOString()}]){
  assert.equal((await makeHostedPreviewFetch({...deps,env:{...actual,...patch}})(call())).status,503);
 }
 const handler=makeHostedPreviewFetch(deps);
 for(const path of ['/api/portal/aanbod','/api/portal/akkoorden/registratie','/api/portal/voorwaarden','/api/verkoper/mandaat','/api/portal/account/status?x=1'])assert.equal((await handler(call(path))).status,403);
 assert.equal((await handler(call(undefined,'a.b.c','{}'))).status,403);
 assert.equal((await handler(call(undefined,'invalid'))).status,401);
 assert.equal(opened,0);assert.equal(executed,0);
 assert.equal((await handler(call(undefined,'x.y.z'))).status,401);
 assert.equal(executed,0);
 assert.equal((await handler(call())).status,200);assert.equal(executed,1);assert.equal(verified,2);
 const cutoff=makeHostedPreviewFetch({...deps,now:()=>now+3600000-1000});
 assert.equal((await cutoff(call())).status,503);assert.equal(executed,1);
});


test('external registration allows only the configured version, exact synthetic party and explicit consent',async()=>{
 const id='prj_c1Y9znOjf4LXIJlig25Kzpugs445',subject='b1700000-0000-4000-8000-000000000003',version='b1700000-0000-4000-8000-000000000030',hash='a'.repeat(64),now=Date.now();
 const actual={...env,VERCEL_PROJECT_ID:id,BITO_CONNECT_VERCEL_PROJECT_ID:id,BITO_CONNECT_EXTERNAL_ACCEPTANCE_ENABLED:'true',BITO_CONNECT_EXTERNAL_ACCEPTANCE_SUBJECT:subject,BITO_CONNECT_EXTERNAL_ACCEPTANCE_EXPIRES:new Date(now+3600000).toISOString(),BITO_CONNECT_EXTERNAL_ACCEPTANCE_NDA_VERSION:version,BITO_CONNECT_EXTERNAL_ACCEPTANCE_NDA_HASH:hash};
 const party={naam:'SYNTHETISCH - Connect testinvesteerder',adres:'Teststraat 1 0000 XX Testplaats',land:'NL',registratienummer:'TEST-INV-001',vertegenwoordiger:'Fictieve Investeerder'};
 let dispatched=0;
 const deps={env:actual,inventory,now:()=>now,createDbs:()=>({dbs:{}}),compose:()=>async()=>{dispatched++;return new Response('ok');},createAcceptanceVerifier:()=>async()=>true};
 const handler=makeHostedPreviewFetch(deps);
 const call=body=>req('/api/portal/akkoorden/registratie',{headers:{Authorization:'Bearer a.b.c','Content-Type':'application/json'},body:JSON.stringify(body)});
 const confirm={actie:'bevestigen',versie:version,hash,accountRevision:0,partij:party,bevoegd:true,akkoord:true};
 for(const invalid of [{...confirm,versie:subject},{...confirm,hash:'b'.repeat(64)},{...confirm,accountRevision:1},{...confirm,bevoegd:false},{...confirm,akkoord:false},{...confirm,partij:{...party,naam:'Other'}},{...confirm,extra:true}]){
  assert.equal((await handler(call(invalid))).status,403);
 }
 assert.equal(dispatched,0);
 assert.equal((await makeHostedPreviewFetch({...deps,env:{...actual,BITO_CONNECT_EXTERNAL_ACCEPTANCE_NDA_HASH:undefined}})(call({actie:'lezen'}))).status,503);
 assert.equal((await handler(call({actie:'lezen'}))).status,200);
 assert.equal((await handler(call(confirm))).status,200);
 assert.equal(dispatched,2);
});


test('CRM fixture review allows only fixed approval contract with separate proof binding',async()=>{
 const id='prj_yqF0AaRVQoEIFSI5ggpds58pEkyM',crm='https://crm-fixture.vercel.app',now=Date.now(),objectId='b1700000-0000-4000-8000-000000000001',accountId='b1700000-0000-4000-8000-000000000031',version='b1700000-0000-4000-8000-000000000030',proof='b1700000-0000-4000-8000-000000000032',hash='a'.repeat(64);
 const admin={...env,VERCEL_PROJECT_ID:id,VERCEL_URL:'crm-fixture.vercel.app',BITO_CONNECT_CRM_VERCEL_PROJECT_ID:id,BITO_CONNECT_HOSTING_ENABLED:'false',BITO_CONNECT_BROWSER_AUTH_ENABLED:'false',BITO_CONNECT_CRM_HOSTING_ENABLED:'true',BITO_CONNECT_PORTAL_PREVIEW_ORIGIN:origin,BITO_CONNECT_CRM_ACCEPTANCE_ENABLED:'true',BITO_CONNECT_CRM_ACCEPTANCE_SUBJECT:'b1700000-0000-4000-8000-000000000002',BITO_CONNECT_EXTERNAL_ACCEPTANCE_SUBJECT:'b1700000-0000-4000-8000-000000000003',BITO_CONNECT_CRM_FIXTURE_OBJECT_ID:objectId,BITO_CONNECT_CRM_ACCEPTANCE_EXPIRES:new Date(now+3600000).toISOString(),BITO_CONNECT_CRM_ACCEPTANCE_NDA_VERSION:version,BITO_CONNECT_CRM_ACCEPTANCE_NDA_HASH:hash};
 delete admin.BITO_CONNECT_VERCEL_PROJECT_ID;
 const {makeHostedCrmFetch}=await import('./hosted-preview.mjs');
 let executed=0;
 const deps={env:admin,inventory,now:()=>now,createDbs:()=>({dbs:{}}),compose:()=>async()=>{executed++;return new Response('ok');},createAcceptanceVerifier:(_c,_d,s)=>async(t,r)=>{const cmd=await r.clone().json();return t==='a.b.c'&&s.review.version===version&&s.review.hash===hash&&cmd.accountId===accountId&&(cmd.actie==='lezen'||cmd.bewijs===proof);}};
 const request=body=>new Request(crm+'/api/internal/connect/onboarding-review',{method:'POST',headers:{Origin:crm,'x-vercel-deployment-url':'crm-fixture.vercel.app','x-vercel-forwarded-for':'192.0.2.1',Authorization:'Bearer a.b.c','Content-Type':'application/json'},body:JSON.stringify(body)});
 const party={naam:'SYNTHETISCH - Connect testinvesteerder',adres:'Teststraat 1 0000 XX Testplaats',land:'NL',registratienummer:'TEST-INV-001',vertegenwoordiger:'Fictieve Investeerder'};
 const approval={actie:'goedkeuren',accountId,expectedRevision:0,bewijs:proof,relatieId:'b1700000-0000-4000-8000-000000000010',contactpersoonId:'b1700000-0000-4000-8000-000000000011',partij:party,bevoegdheidGecontroleerd:true,partijGecontroleerd:true,referentie:'SYNTHETISCH - technische acceptatie'};
 const handler=makeHostedCrmFetch(deps);
 for(const invalid of [{...approval,expectedRevision:1},{...approval,relatieId:objectId},{...approval,contactpersoonId:objectId},{...approval,partij:{...party,naam:'Other'}},{...approval,partijGecontroleerd:false},{...approval,bevoegdheidGecontroleerd:false},{...approval,referentie:'Real review'},{...approval,actie:'heractiveren'},{...approval,vervangAkkoordbewijs:proof}])assert.equal((await handler(request(invalid))).status,403);
 assert.equal((await makeHostedCrmFetch({...deps,env:{...admin,BITO_CONNECT_CRM_ACCEPTANCE_NDA_VERSION:undefined,BITO_CONNECT_CRM_ACCEPTANCE_NDA_HASH:undefined}})(request({actie:'lezen',accountId}))).status,403);
 assert.equal((await handler(request({...approval,accountId:objectId}))).status,401);
 assert.equal((await handler(request({...approval,bewijs:objectId}))).status,401);
 assert.equal(executed,0);
 assert.equal((await handler(request({actie:'lezen',accountId}))).status,200);
 assert.equal((await handler(request(approval))).status,200);
 assert.equal(executed,2);
});


test('full synthetic chain rejects nonfixture documents, revisions, recipients and commands',async()=>{
 const {allowSyntheticLegal,syntheticDocuments,syntheticObjectSelection,syntheticLegalHash}=await import('./synthetic-legal-acceptance.mjs');
 const {allowCrmChain,allowExternalChain,fixtureChain:f,verifyChainResponse}=await import('./synthetic-chain-acceptance.mjs');
 const template='/api/internal/connect/templates',publication='/api/internal/connect/publicatie',legal='/api/internal/connect/objectvoorwaarden',external='https://connect-fixture.vercel.app';
 for(const d of syntheticDocuments){
  const cmd={actie:'opslaan',key:d.key,expectedRevision:0,kind:d.kind,language:d.language,title:d.title,text:d.text};
  assert.equal(allowSyntheticLegal(template,cmd,true),true);
  assert.equal(allowSyntheticLegal(template,{...cmd,text:'real document'},true),false);
  assert.equal(allowSyntheticLegal(template,{...cmd,expectedRevision:1},true),false);
  if(d.key!=='platform_nda_nl')assert.equal(allowSyntheticLegal(template,cmd,false),false);
 }
 const cfg={actie:'opslaan',objectId:f.objectId,publicationId:f.publicationId,expectedPublicationRevision:2,expectedConfigRevision:0,selection:syntheticObjectSelection};
 assert.ok(allowSyntheticLegal(legal,cfg,true));
 assert.equal(allowSyntheticLegal(legal,{...cfg,selection:{...cfg.selection,fee:{...cfg.selection.fee,percentageBp:300}}},true),false);
 assert.equal(allowSyntheticLegal(legal,cfg,false),false);
 const save={actie:'opslaan',objectId:f.objectId,id:f.publicationId,expectedRevision:1,wijzigingen:{niveau:'geselecteerd',inhoud:f.content,teaser:null,relatieMachtigingen:[f.investorId],accountMachtigingen:[]}};
 assert.ok(allowCrmChain(publication,save));
 for(const bad of [{...save,id:f.objectId},{...save,expectedRevision:2},{...save,wijzigingen:{...save.wijzigingen,niveau:'besloten'}},{...save,wijzigingen:{...save.wijzigingen,relatieMachtigingen:[f.sellerId]}},{...save,wijzigingen:{...save.wijzigingen,accountMachtigingen:[f.sellerId]}}])assert.equal(allowCrmChain(publication,bad),false);
 const publish={actie:'publiceren',objectId:f.objectId,id:f.publicationId,expectedRevision:2,expectedConfigRevision:1};
 assert.ok(allowCrmChain(publication,publish));assert.equal(allowCrmChain(publication,{...publish,expectedConfigRevision:2}),false);
 const invite={actie:'uitnodigen',objectId:f.objectId,expectedMandate:null,partijId:f.sellerId,contactId:f.sellerContact,voorwaarden:f.mandate,gecontroleerd:true};
 assert.ok(allowCrmChain('/api/internal/connect/mandaatlink',invite));assert.equal(allowCrmChain('/api/internal/connect/mandaatlink',{...invite,voorwaarden:{...f.mandate,dagen:90}}),false);
 const target={id:f.publicationId,revision:3},action={actie:'interesse',...target},url=p=>new URL(external+p);
 assert.ok(allowExternalChain(url('/api/portal/voorwaarden'),action));assert.equal(allowExternalChain(url('/api/portal/voorwaarden'),{...action,revision:4}),false);
 assert.ok(allowExternalChain(url('/api/portal/aanbod/detail?id='+f.publicationId),null));assert.equal(allowExternalChain(url('/api/portal/aanbod/detail?id='+f.sellerId),null),false);
 assert.equal(allowExternalChain(url('/api/portal/aanbod?cursor=abc'),null),false);
 const consent={actie:'bevestigen',versie:f.bidId,hash:syntheticLegalHash,bevoegd:true,akkoord:true};
 assert.ok(allowExternalChain(url('/api/portal/akkoorden/platform'),consent));
 assert.equal(allowExternalChain(url('/api/portal/akkoorden/platform'),{...consent,hash:'0'.repeat(64)}),false);
 const b={actie:'bod',...target,requestId:f.bidId,bevestigd:true,bod:{bedrag:475000,karakter:'indicatief',kosten:'kk',financiering:'nader_te_bepalen',dd:'ja',geldigTot:'2026-12-05',levering:null,voorwaarden:'SYNTHETISCH - geen echt bod'}};
 assert.ok(allowExternalChain(url('/api/portal/voorwaarden'),b));assert.equal(allowExternalChain(url('/api/portal/voorwaarden'),{...b,bod:{...b.bod,bedrag:1}}),false);
 assert.equal(await verifyChainResponse('/api/portal/aanbod',new Response(JSON.stringify({items:[target],nextCursor:null}))),true);
 assert.equal(await verifyChainResponse('/api/portal/aanbod',new Response(JSON.stringify({items:[{...target,id:f.sellerId}],nextCursor:null}))),false);
 assert.equal(await verifyChainResponse('/api/portal/aanbod',new Response(JSON.stringify({items:[target],nextCursor:'unexpected'}))),false);
});
test('synthetic legal state guard rejects a real draft or a mismatched release',async()=>{
 const {verifySyntheticLegalState,syntheticDocuments}=await import('./synthetic-legal-acceptance.mjs');
 const f=syntheticDocuments[0],actor='b1700000-0000-4000-8000-000000000002',snapshot='b1700000-0000-4000-8000-000000000030';
 const db=result=>({query:async()=>({rows:[{result}]})});
 const draft={key:f.key,revision:1,kind:f.kind,language:f.language,title:f.title,text:f.text};
 const review={actie:'beoordeling_registreren',key:f.key,expectedRevision:1,reviewer:f.reviewer,reviewReference:f.reviewReference};
 const path='/api/internal/connect/templates';
 assert.ok(await verifySyntheticLegalState(path,review,db({key:f.key,concept:draft,laatsteVersie:null}),actor,true));
 assert.equal(await verifySyntheticLegalState(path,review,db({key:f.key,concept:{...draft,text:'real'},laatsteVersie:null}),actor,true),false);
 const release={actie:'vrijgeven',key:f.key,expectedRevision:1,snapshotId:snapshot,expectedReleaseId:null,bevestigd:true};
 const h={snapshotId:snapshot,conceptRevisie:1,tekst:f.text,titel:f.title,hash:f.hash,reviewer:f.reviewer,reviewReference:f.reviewReference,releaseId:null,versie:null};
 assert.ok(await verifySyntheticLegalState('/api/internal/connect/documenten',release,db({key:f.key,items:[h]}),actor,true));
 assert.equal(await verifySyntheticLegalState('/api/internal/connect/documenten',release,db({key:f.key,items:[{...h,snapshotId:actor}]}),actor,true),false);
});
test('full chain hosted scope remains opt-in and rejects a different fixture account or publication',async()=>{
 const {fixtureChain:f}=await import('./synthetic-chain-acceptance.mjs');
 const id='prj_c1Y9znOjf4LXIJlig25Kzpugs445',now=Date.now();
 const actual={...env,VERCEL_PROJECT_ID:id,BITO_CONNECT_VERCEL_PROJECT_ID:id,BITO_CONNECT_EXTERNAL_ACCEPTANCE_ENABLED:'true',BITO_CONNECT_EXTERNAL_ACCEPTANCE_SUBJECT:'b1700000-0000-4000-8000-000000000003',BITO_CONNECT_EXTERNAL_ACCEPTANCE_EXPIRES:new Date(now+3600000).toISOString()};
 let called=0;
 const deps={env:actual,inventory,now:()=>now,createDbs:()=>({dbs:{}}),compose:()=>async()=>{called++;return new Response(JSON.stringify({items:[{id:f.publicationId,revision:3}],nextCursor:null}));},createAcceptanceVerifier:()=>async t=>t==='a.b.c'};
 const list=token=>req('/api/portal/aanbod',{headers:{Authorization:'Bearer '+token}});
 assert.equal((await makeHostedPreviewFetch(deps)(list('a.b.c'))).status,403);assert.equal(called,0);
 const chain=makeHostedPreviewFetch({...deps,env:{...actual,BITO_CONNECT_EXTERNAL_ACCEPTANCE_CHAIN_ENABLED:'true'}});
 assert.equal((await chain(list('x.y.z'))).status,401);assert.equal(called,0);
 assert.equal((await chain(list('a.b.c'))).status,200);assert.equal(called,1);
 assert.equal((await chain(req('/api/portal/aanbod/detail?id='+f.sellerId,{headers:{Authorization:'Bearer a.b.c'}}))).status,403);
 assert.equal(called,1);
});


test('hosted account-status accepts null or genuinely empty stream, never a payload',async()=>{
 const id='prj_c1Y9znOjf4LXIJlig25Kzpugs445',now=Date.now();
 const actual={...env,VERCEL_PROJECT_ID:id,BITO_CONNECT_VERCEL_PROJECT_ID:id,BITO_CONNECT_EXTERNAL_ACCEPTANCE_ENABLED:'true',BITO_CONNECT_EXTERNAL_ACCEPTANCE_CHAIN_ENABLED:'true',BITO_CONNECT_EXTERNAL_ACCEPTANCE_SUBJECT:'b1700000-0000-4000-8000-000000000003',BITO_CONNECT_EXTERNAL_ACCEPTANCE_EXPIRES:new Date(now+3600000).toISOString()};
 let called=0;
 const handler=makeHostedPreviewFetch({env:actual,inventory,now:()=>now,createDbs:()=>({dbs:{}}),compose:()=>async()=>{called++;return new Response(JSON.stringify({ok:true,status:'in_beoordeling',toegang:false}));},createAcceptanceVerifier:()=>async t=>t==='a.b.c'});
 const request=(body,headers={})=>req('/api/portal/account/status',{headers:{Authorization:'Bearer a.b.c',...headers},...(body===undefined?{}:{body,duplex:'half'})});
 assert.equal((await handler(request())).status,200);
 assert.equal((await handler(request(new ReadableStream({start(c){c.close();}}),{'Content-Length':'0'}))).status,200);
 assert.equal((await handler(request(new ReadableStream({start(c){c.enqueue(new Uint8Array([32]));c.close();}})))).status,403);
 assert.equal((await handler(request('{}',{'Content-Type':'application/json'}))).status,403);
 assert.equal((await handler(request(undefined,{'Content-Length':'1'}))).status,403);
 assert.equal((await handler(request(undefined,{Origin:'https://other.invalid'}))).status,403);
 assert.equal(called,2);
});
test('synthetic platform activation resumes from exact released fixture only',async()=>{
 const {verifySyntheticLegalState,syntheticDocuments}=await import('./synthetic-legal-acceptance.mjs');
 const f=syntheticDocuments[0],actor='b1700000-0000-4000-8000-000000000002',releaseId='b1700000-0000-4000-8000-000000000030';
 const history={key:f.key,items:[{conceptRevisie:1,tekst:f.text,titel:f.title,hash:f.hash,reviewer:f.reviewer,reviewReference:f.reviewReference,releaseId,versie:1}]};
 const status={latest:{releaseId,versie:1,hash:f.hash},current:null};
 const db=(h=history,s=status)=>({query:async sql=>({rows:[{result:sql.includes('runtime_platform_activation_status')?s:h}]})});
 const path='/api/internal/connect/platform-activering',activate={actie:'activeren',releaseId,expectedTermsId:null,hash:f.hash,bevestigd:true};
 assert.ok(await verifySyntheticLegalState(path,{actie:'lezen'},db(),actor,true));
 assert.ok(await verifySyntheticLegalState(path,activate,db(),actor,true));
 assert.equal(await verifySyntheticLegalState(path,{...activate,releaseId:actor},db(),actor,true),false);
 assert.equal(await verifySyntheticLegalState(path,activate,db({...history,items:[{...history.items[0],tekst:'not synthetic'}]}),actor,true),false);
 assert.equal(await verifySyntheticLegalState(path,{actie:'lezen'},db(history,{...status,latest:{...status.latest,hash:'0'.repeat(64)}}),actor,true),false);
});


test('transaction pooler is opt-in and bound to the exact isolated HTTP project pair and port',async()=>{
 const {freshStagingPortInventory,validateFreshStagingDb,validateFreshHttpDbConfigs}=await import('./fresh-staging-db.mjs');
 const pooler={BITO_CONNECT_CRM_POOLER_HOST:'aws-1-eu-north-1.pooler.supabase.com',BITO_CONNECT_EXTERNAL_POOLER_HOST:'aws-1-eu-north-1.pooler.supabase.com',BITO_CONNECT_POOLER_MODE:'transaction'};
 const {configs}=readHostedPreviewEnv({...env,...pooler},freshStagingPortInventory());
 assert.equal(Object.keys(configs).length,17);
 assert.ok(Object.values(configs).every(c=>c.transport==='transaction-pooler'&&c.port===6543));
 assert.doesNotThrow(()=>validateFreshHttpDbConfigs(configs));
 for(const patch of [{port:5432},{user:'postgres'},{environment:'production'},{host:'localhost'},{projectRef:'z'.repeat(20)}])assert.throws(()=>validateFreshStagingDb('budget',{...configs.budget,...patch}));
 assert.throws(()=>validateFreshStagingDb('brochure',{...configs.budget,user:'bito_portal_brochure_generator.'+configs.budget.projectRef}));
 assert.throws(()=>readHostedPreviewEnv({...env,BITO_CONNECT_POOLER_MODE:'transaction'},freshStagingPortInventory()));
 assert.throws(()=>readHostedPreviewEnv({...env,...pooler,BITO_CONNECT_POOLER_MODE:'unknown'},freshStagingPortInventory()));
});


test('scoped empty hosted offers reach the strict downstream adapter with a null body',async()=>{
 const id='prj_c1Y9znOjf4LXIJlig25Kzpugs445',now=Date.now();
 const actual={...env,VERCEL_PROJECT_ID:id,BITO_CONNECT_VERCEL_PROJECT_ID:id,BITO_CONNECT_EXTERNAL_ACCEPTANCE_ENABLED:'true',BITO_CONNECT_EXTERNAL_ACCEPTANCE_CHAIN_ENABLED:'true',BITO_CONNECT_EXTERNAL_ACCEPTANCE_SUBJECT:'b1700000-0000-4000-8000-000000000003',BITO_CONNECT_EXTERNAL_ACCEPTANCE_EXPIRES:new Date(now+3600000).toISOString()};
 const publicationId='b51a8ba7-a15c-44d3-80f3-df94194dc6d3';
 let called=0;
 const handler=makeHostedPreviewFetch({env:actual,inventory,now:()=>now,createDbs:()=>({dbs:{}}),compose:()=>async r=>{
  called++;assert.equal(r.body,null);assert.equal(r.headers.get('Authorization'),'Bearer a.b.c');assert.equal(r.headers.get('Origin'),origin);
  return new Response(JSON.stringify(new URL(r.url).pathname.endsWith('/detail')?{ok:true,item:{id:publicationId,revision:3}}:{ok:true,items:[],nextCursor:null}));
 },createAcceptanceVerifier:()=>async t=>t==='a.b.c'});
 for(const path of ['/api/portal/aanbod','/api/portal/aanbod/detail?id='+publicationId]){
  const request=(body,headers={})=>req(path,{headers:{Authorization:'Bearer a.b.c',...headers},...(body===undefined?{}:{body,duplex:'half'})});
  assert.equal((await handler(request())).status,200);
  assert.equal((await handler(request(new ReadableStream({start(c){c.close();}}),{'Content-Length':'0'}))).status,200);
  assert.equal((await handler(request(new ReadableStream({start(c){c.enqueue(new Uint8Array([32]));c.close();}})))).status,403);
  assert.equal((await handler(request('{}',{'Content-Type':'application/json'}))).status,403);
  assert.equal((await handler(request(undefined,{'Content-Length':'1'}))).status,403);
 }
 assert.equal(called,4);
});


test('closed CRM rehearsal admits only fixed fixture reads, with no writes or legacy scope fallback',async()=>{
 const {closedCrmFixture:f,closedCrmReadPaths,allowClosedCrmRead,verifyClosedCrmRead}=await import('./closed-crm-read-acceptance.mjs');
 const {fixtureChain}=await import('./synthetic-chain-acceptance.mjs');
 const {makeHostedCrmFetch,readCrmAcceptanceScope,HOSTED_INTERNAL_PATHS}=await import('./hosted-preview.mjs');
 const crm='https://crm-fixture.vercel.app',now=Date.now(),issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1';
 const admin={...env,VERCEL_PROJECT_ID:f.project,VERCEL_URL:'crm-fixture.vercel.app',BITO_CONNECT_CRM_VERCEL_PROJECT_ID:f.project,BITO_CONNECT_HOSTING_ENABLED:'false',BITO_CONNECT_BROWSER_AUTH_ENABLED:'false',BITO_CONNECT_CRM_HOSTING_ENABLED:'true',BITO_CONNECT_PORTAL_PREVIEW_ORIGIN:origin,BITO_CONNECT_CRM_ACCEPTANCE_ENABLED:'true',BITO_CONNECT_CRM_READONLY_ACCEPTANCE_ENABLED:'true',BITO_CONNECT_CRM_ACCEPTANCE_CHAIN_ENABLED:'false',BITO_CONNECT_CRM_ACCEPTANCE_LEGAL_ENABLED:'false',BITO_CONNECT_CRM_ACCEPTANCE_SUBJECT:f.subject,BITO_CONNECT_EXTERNAL_ACCEPTANCE_SUBJECT:f.externalSubject,BITO_CONNECT_CRM_FIXTURE_OBJECT_ID:f.objectId,BITO_CONNECT_CRM_ACCEPTANCE_EXPIRES:new Date(now+3600000).toISOString()};
 delete admin.BITO_CONNECT_VERCEL_PROJECT_ID;
 const prefix='/api/internal/connect/',obj={objectId:f.objectId},rel={relatieId:f.relationId},proof=f.accountId;
 const reads=[
 ['accounts',{actie:'lezen',cursor:null}],['publicatie',{actie:'lezen',...obj}],['mandaatlink',{actie:'lezen',...obj}],
 ['objectvoorwaarden',{actie:'lezen',...obj,publicationId:f.publicationId}],
 ['interesse',{actie:'interesse_historie',...obj,relatieId:null,cursor:null}],
 ['voorwaardenhistorie',{actie:'historie',...obj,...rel,cursor:null}],['voorwaardenhistorie',{actie:'bewijs',...obj,relatieId:null,bewijs:proof}],
 ['templates',{actie:'lezen',key:'platform_nda_nl'}],['documenten',{actie:'historie',key:'buyer_fee_nl'}],
 ['platform-activering',{actie:'lezen'}],['relatieakkoorden',{...rel,cursor:null}],['relatieakkoord-pdf',{...rel,bewijs:proof}],
 ['document-pdf',{key:'object_nda_c01_nl',releaseId:proof}]
 ];
 const scope=readCrmAcceptanceScope(admin,now);assert.equal(scope.readonly,true);
 assert.equal(scope.chain,undefined);assert.equal(scope.legal,undefined);
 assert.ok(closedCrmReadPaths.every(x=>HOSTED_INTERNAL_PATHS.includes(x)));
 for(const patch of [{BITO_CONNECT_CRM_ACCEPTANCE_ENABLED:'false'},{BITO_CONNECT_CRM_ACCEPTANCE_CHAIN_ENABLED:'true'},{BITO_CONNECT_CRM_ACCEPTANCE_LEGAL_ENABLED:'true'},{BITO_CONNECT_CRM_ACCEPTANCE_SUBJECT:f.externalSubject},{BITO_CONNECT_EXTERNAL_ACCEPTANCE_SUBJECT:f.subject},{BITO_CONNECT_CRM_FIXTURE_OBJECT_ID:f.accountId},{VERCEL_PROJECT_ID:'prj_otherProject12345'},{BITO_CONNECT_CRM_ACCEPTANCE_EXPIRES:new Date(now-1).toISOString()}])assert.throws(()=>readCrmAcceptanceScope({...admin,...patch},now));
 let opened=0,closed=0,dispatched=0;
 const deps={env:admin,inventory,now:()=>now,createDbs:()=>{opened++;return {dbs:{},async close(){closed++;}};},createAcceptanceVerifier:(_c,_d,s)=>async t=>s.readonly&&t==='a.b.c',compose:()=>async r=>{dispatched++;return new Response(JSON.stringify(await r.json()));}};
 const handler=makeHostedCrmFetch(deps);
 const request=(path,body,token='a.b.c')=>new Request(crm+prefix+path,{method:'POST',headers:{Origin:crm,'x-vercel-deployment-url':'crm-fixture.vercel.app','x-vercel-forwarded-for':'192.0.2.1',Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 for(const [path,body] of [...reads.map(([path,body])=>[path,{...body,extra:true}]),['publicatie',{actie:'aanmaken',...obj}],['publicatie',{actie:'publiceren',...obj,id:f.publicationId,expectedRevision:4}],['accounts',{actie:'status',accountId:f.accountId,expectedRevision:2,statusActie:'heractiveren'}],['onboarding-review',{actie:'lezen',accountId:f.accountId}],['mandaatlink',{actie:'uitnodigen',...obj}],['templates',{actie:'opslaan',key:'platform_nda_nl'}],['documenten',{actie:'vrijgeven',key:'platform_nda_nl'}],['platform-activering',{actie:'activeren'}],['objectvoorwaarden',{actie:'opslaan',...obj,publicationId:f.publicationId}],['interesse',{actie:'interesse_historie',...obj,relatieId:f.accountId,cursor:null}],['relatieakkoorden',{relatieId:f.accountId,cursor:null}],['relatieakkoord-pdf',{...rel,bewijs:'bad'}],['document-pdf',{key:'unreviewed',releaseId:proof}],['contacttoegang',{actie:'lezen',...rel}]]){
  assert.equal(allowClosedCrmRead(prefix+path,body),false);assert.equal((await handler(request(path,body))).status,403);
 }
 assert.equal(opened,0);assert.equal(dispatched,0);
 assert.equal((await handler(request('accounts',reads[0][1],'x.y.z'))).status,401);
 for(const [path,body] of reads){assert.equal(allowClosedCrmRead(prefix+path,body),true);assert.equal((await handler(request(path,body))).status,200);}
 assert.equal(opened,reads.length+1);assert.equal(closed,opened);assert.equal(dispatched,reads.length);
 const failed=makeHostedCrmFetch({...deps,compose:()=>async()=>{throw Error('offline');}});
 assert.equal((await failed(request('accounts',reads[0][1]))).status,503);
 assert.equal(closed,opened,'Failed read must close clients');
 const rejected=makeHostedCrmFetch({...deps,createAcceptanceVerifier:()=>{throw Error('initialization failed');}});
 assert.equal((await rejected(request('accounts',reads[0][1]))).status,503);
 assert.equal(closed,opened,'Failed initialization must close clients');
 const account={id:f.accountId,issuer,subject:f.externalSubject,status:'opgeschort',revision:2,relatieId:f.relationId,contactpersoonId:fixtureChain.investorContact};
 const concept={id:f.publicationId,status:'gepauzeerd',revision:4,niveau:'geselecteerd',inhoud:fixtureChain.content,relatieMachtigingen:[f.relationId],accountMachtigingen:[]};
 const port=x=>({query:async()=>({rows:[{result:x}]})});
 const dbs={account:port([account]),publication:port({objectId:f.objectId,concept})};
 const check=(d,a=f.subject,s=f.externalSubject)=>verifyClosedCrmRead(prefix+'publicatie',reads[1][1],d,a,issuer,s);
 assert.equal(await check(dbs),true);
 assert.equal(await check(dbs,f.externalSubject),false);
 assert.equal(await check(dbs,f.subject,f.subject),false);
 assert.equal(await check({...dbs,account:port([account,account])}),false);
 assert.equal(await check({...dbs,account:port([{...account,status:'goedgekeurd'}])}),false);
 for(const patch of [{status:'gepubliceerd'},{revision:3},{inhoud:{...concept.inhoud,titel:'Other'}},{relatieMachtigingen:[f.accountId]},{accountMachtigingen:[f.accountId]}])assert.equal(await check({...dbs,publication:port({objectId:f.objectId,concept:{...concept,...patch}})}),false);
});
