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
