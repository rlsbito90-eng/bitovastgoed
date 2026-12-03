import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build} from 'vite';
import {makeFullCrmConfig} from './full-crm-config.mjs';
import {makeFullCrmFetch,isolatedAuthOrigin} from './full-crm-transport.mjs';
import {closedCrmFixture} from '../portal-server/closed-crm-read-acceptance.mjs';

const origin='https://bito-connect-crm-preview-fixture-bitovastgoed.vercel.app';
const config={origin,url:isolatedAuthOrigin,subject:closedCrmFixture.subject,publishableKey:'sb_publishable_synthetic_browser_fixture_only'};
const calls=[];
const send=makeFullCrmFetch(origin,async r=>{calls.push(r);return new Response('{}');});
const read={method:'POST',headers:{Authorization:'Bearer a.b.c','Content-Type':'application/json'},body:JSON.stringify({actie:'lezen',cursor:null}),credentials:'omit'};
await send('/api/internal/connect/accounts',read);
assert.equal(calls[0].credentials,'same-origin');assert.equal(calls[0].mode,'same-origin');assert.equal(calls[0].referrerPolicy,'strict-origin');assert.equal(calls[0].cache,'no-store');
await send(isolatedAuthOrigin+'/auth/v1/token?grant_type=password',{method:'POST',body:'{}'});
assert.equal(calls[1].credentials,'omit');assert.equal(calls[1].referrerPolicy,'no-referrer');
await send(isolatedAuthOrigin+'/auth/v1/user',{method:'GET'});
await send(isolatedAuthOrigin+'/auth/v1/logout?scope=local',{method:'POST'});
for(const [path,init] of [
 ['/api/internal/connect/accounts',{...read,body:JSON.stringify({actie:'status'})}],
 ['/api/internal/connect/publicatie',{...read,body:JSON.stringify({actie:'publiceren'})}],
 ['/api/internal/connect/mandaatlink',{...read,body:JSON.stringify({actie:'uitnodigen'})}],
 ['/api/internal/connect/accounts',{...read,headers:{'Content-Type':'application/json'}}],
 ['/api/internal/connect/accounts?other=true',read],
 ['/api/internal/connect/onboarding-review',read],
 ['/api/internal/connect/contacttoegang',read],
 ['/api/portal/aanbod',read],
 ['/rest/v1/objecten',{method:'GET'}],
 [isolatedAuthOrigin+'/rest/v1/objecten',{method:'GET'}],
 [isolatedAuthOrigin+'/auth/v1/signup',{method:'POST'}],
 [isolatedAuthOrigin+'/auth/v1/token?grant_type=refresh_token',{method:'POST'}],
 [isolatedAuthOrigin+'/auth/v1/logout?scope=global',{method:'POST'}],
 ['https://bitovastgoed.vercel.app/api/internal/connect/accounts',read],
 ['https://example.invalid/',read]
])await assert.rejects(send(path,init));
assert.equal(calls.length,4,'Disallowed request reached network');
assert.throws(()=>makeFullCrmFetch('https://bitovastgoed.vercel.app',fetch));
for(const patch of [{origin:'https://bitovastgoed.vercel.app'},{url:'https://example.invalid'},{subject:'other'},{publishableKey:'sb_secret_not_allowed'}])assert.throws(()=>makeFullCrmConfig({...config,...patch}));
console.log('PASS: full CRM browser transport permits only read commands, isolated auth and same-origin hosting cookie');
const outDir=await mkdtemp(join(tmpdir(),'bito-full-crm-build-'));
try{
 await build({configFile:false,...makeFullCrmConfig(config,{outDir}),logLevel:'error'});
 const html=await readFile(join(outDir,'index.html'),'utf8');
 assert.match(html,/Content-Security-Policy/);
 assert.match(html,/uitsluitend raadplegen/);
 assert.ok(html.includes(isolatedAuthOrigin));
 assert.ok(!html.includes('main.js'),'Old test console used');
 const assets=await readdir(join(outDir,'assets'));
 assert.ok(assets.some(x=>x.endsWith('.js')));
 assert.ok(!assets.some(x=>x.endsWith('.map')));
 assert.ok((await readdir(outDir)).includes('logo-bito-vastgoed.png'));
 const js=(await Promise.all(assets.filter(x=>x.endsWith('.js')).map(x=>readFile(join(outDir,'assets',x),'utf8')))).join('\n');
 assert.ok(js.includes(config.publishableKey)&&js.includes(closedCrmFixture.subject));
 assert.ok(!js.includes('BITO_CONNECT_PORT_PASSWORDS')&&!js.includes('BITO_CONNECT_EXTERNAL_SECRET'));
 console.log('PASS: isolated full CRM production-mode browser build, synthetic provider and no server module/credential bundle');
}finally{await rm(outDir,{recursive:true,force:true});}
