import assert from 'node:assert/strict';
import {once} from 'node:events';
import postgres from 'postgres';
import {createBrochureDb} from './brochure-db.mjs';
import {createBrochureHttpServer} from './brochure-http.mjs';
import {maakBrochureHttp} from '../src/lib/portal/server/brochureHttp.ts';
assert.equal(process.env.PGHOST,'127.0.0.1');assert.equal(process.env.PGDATABASE,'portal_ci');assert.equal(process.env.PGUSER,'postgres');assert.equal(process.env.PGPASSWORD,'disposable_ci_only');
const origin='https://connect.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
const id='10000000-0000-4000-8000-000000000041',path='/api/portal/aanbod/brochure?id='+id+'&revision=1';
const db=createBrochureDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_offer_reader',password:'fixture_offer_reader_only',externalIssuer,ciFixture:true});
// Administrator connection is ONLY for mutating synthetic test fixtures.
const admin=postgres({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',username:'postgres',password:'disposable_ci_only',max:1});
let allow=true;
const handler=maakBrochureHttp({origin,externalIssuer,internalIssuer,allowRequest:async()=>allow,verify:async token=>{
 if(token==='fixture.approved')return {issuer:externalIssuer,subject:'http-approved',emailVerified:true};
 if(token==='fixture.pending')return {issuer:externalIssuer,subject:'http-pending',emailVerified:true};
 if(token==='fixture.revoked')return {issuer:externalIssuer,subject:'http-revoked',emailVerified:true};
 if(token==='fixture.internal')return {issuer:internalIssuer,subject:'http-approved',emailVerified:true};
 return null;
},readBrochure:db.readBrochure});
const server=createBrochureHttpServer({handler,origin});
try{
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 const call=(token='fixture.approved',target=path,o=origin)=>fetch(base+target,{method:'POST',headers:{Origin:o,Authorization:'Bearer '+token}});
 const r=await call();assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.match(r.headers.get('content-disposition'),/Brochure/);assert.equal(await r.text(),'%PDF-fixture-http');
 for(const token of ['fixture.pending','fixture.revoked'])assert.equal((await call(token)).status,404);
 assert.equal((await call('fixture.internal')).status,401);
 assert.equal((await call('fixture.invalid')).status,401);
 assert.equal((await call('fixture.approved',path+'&variant=im')).status,404);
 assert.equal((await call('fixture.approved','/api/portal/aanbod/im?id='+id)).status,404);
 assert.equal((await call('fixture.approved',path.replace('revision=1','revision=2'))).status,404);
 assert.equal((await call('fixture.approved',path,'https://wrong.invalid')).status,403);
 allow=false;assert.equal((await call()).status,429);allow=true;
 await admin`update public.objecten set portal_ci_toestemming=null where id='20000000-0000-4000-8000-000000000041'`;
 assert.equal((await call()).status,404);
 console.log('PASS: real loopback brochure HTTP to restricted PostgreSQL login; current consent and role isolation');
}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await db.close();await admin.end({timeout:5});}
