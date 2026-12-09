import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeExternalIngressKey} from './external-ingress.mjs';
import {makeInternalIngressKey} from './internal-ingress.mjs';
const origin='https://connect.bitovastgoed.nl',secret='a'.repeat(64),path='/api/portal/account/status';
const request=(headers={},url=origin+path,method='POST',o=origin)=>new Request(url,{method,headers:{Origin:o,...headers}});
test('unverified edge never derives a key',async()=>assert.equal(await makeExternalIngressKey({origin,secret})(request({'x-vercel-forwarded-for':'192.0.2.19'})),null));
test('exact canonical origin and independent ingress namespace',async()=>{
 const get=makeExternalIngressKey({origin,secret,edgeVerified:true}),headers={'x-vercel-forwarded-for':'192.0.2.19'},r=request(headers);
 const key=await get(r);assert.match(key,/^[a-f0-9]{64}$/);assert.equal(key,await get(r));assert.notEqual(key,await makeInternalIngressKey({origin,secret,edgeVerified:true})(r));
 assert.notEqual(key,await get(request({'x-vercel-forwarded-for':'192.0.2.20'})));
 assert.notEqual(key,await makeExternalIngressKey({origin,secret:'b'.repeat(64),edgeVerified:true})(r));
 assert.throws(()=>makeExternalIngressKey({origin:'https://bitovastgoed.vercel.app',secret,edgeVerified:true}));
 assert.throws(()=>makeExternalIngressKey({origin,secret:'short',edgeVerified:true}));
});
test('rejects spoofable fallbacks, multiple addresses, malformed addresses and wrong request scope',async()=>{
 const get=makeExternalIngressKey({origin,secret,edgeVerified:true});
 for(const h of [{'x-forwarded-for':'192.0.2.19'},{'x-real-ip':'192.0.2.19'},{'forwarded':'for=192.0.2.19'},...['192.0.2.19, 198.51.100.27','192.0.2.19:443','fe80::1%eth0','not-an-ip',''].map(ip=>({'x-vercel-forwarded-for':ip}))])assert.equal(await get(request(h)),null);
 const h={'x-vercel-forwarded-for':'192.0.2.19'};
 for(const r of [request(h,origin+path,'GET'),request(h,origin+path,'POST','https://foreign.invalid'),request(h,'https://foreign.invalid'+path),request(h,origin+'/api/verkoper/mandaat'),request(h,origin+'/api/internal/connect/accounts')])assert.equal(await get(r),null);
 assert.equal(await get(request(h)),await get(request({...h,'x-forwarded-for':'198.51.100.27'})));
 assert.equal(await get(request({'x-vercel-forwarded-for':'2001:0db8:0:0:0:0:0:19'})),await get(request({'x-vercel-forwarded-for':'2001:db8::19'})));
});
