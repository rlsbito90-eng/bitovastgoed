import assert from 'node:assert/strict';
import test from 'node:test';
import {makeProtectedCrmFetch} from './protected-fetch.mjs';
test('protected CRM preview keeps Vercel cookie only on allowed relative POSTs with independent bearer',async()=>{
 const calls=[];const send=makeProtectedCrmFetch('https://crm-preview.vercel.app',async(path,init)=>{calls.push({path,init});return new Response('{}');});
 const init={method:'POST',headers:{Authorization:'Bearer a.b.c','Content-Type':'application/json'},credentials:'omit',referrerPolicy:'no-referrer',body:'{}'};
 for(const path of ['/api/internal/connect/accounts','/api/internal/connect/publicatie','/api/internal/connect/onboarding-review','/api/internal/connect/templates','/api/internal/connect/documenten','/api/internal/connect/platform-activering','/api/internal/connect/mandaatlink','/api/internal/connect/objectvoorwaarden','/api/internal/connect/interesse'])await send(path,init);
 assert.equal(calls.length,9);
 for(const {init:actual} of calls){assert.equal(actual.credentials,'same-origin');assert.equal(actual.mode,'same-origin');assert.equal(actual.referrerPolicy,'strict-origin');assert.equal(actual.redirect,'error');assert.equal(actual.cache,'no-store');assert.equal(actual.headers.Authorization,'Bearer a.b.c');assert.equal(actual.body,'{}');}
 for(const path of ['https://crm-preview.vercel.app/api/internal/connect/accounts','//example.org/api/internal/connect/accounts','/api/internal/connect/accounts?x=1','/api/internal/connect/document-pdf','/api/internal/connect/unknown','/api/portal/aanbod'])await assert.rejects(send(path,init));
 await assert.rejects(send('/api/internal/connect/accounts',{...init,method:'GET'}));
 await assert.rejects(send('/api/internal/connect/accounts',{...init,headers:{}}));
 assert.throws(()=>makeProtectedCrmFetch('https://example.org',fetch));
 assert.equal(calls.length,9);
});

test('owner console reports safe HTTP status without passing provider error body',async()=>{
 const send=makeProtectedCrmFetch('https://crm-preview.vercel.app',async()=>new Response('private fixture detail',{status:429}));
 await assert.rejects(send('/api/internal/connect/accounts',{method:'POST',headers:{Authorization:'Bearer a.b.c'}}),e=>e.message==='Acceptatie HTTP 429'&&!e.message.includes('private fixture'));
});
