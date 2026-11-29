import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRegistrationDb} from './registration-db.mjs';
import {createStatusHttpServer} from './status-http.mjs';
import {maakStatusHttpCore} from '../src/lib/portal/server/statusHttpCore.ts';

assert.equal(process.env.PGHOST,'127.0.0.1');
assert.equal(process.env.PGDATABASE,'portal_ci');
const config={enabled:true,portalIssuer:'https://abcdefghijklmnopqrst.supabase.co/auth/v1',crmIssuer:'https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1'};
const origin='https://invest.example.invalid';
const db=createRegistrationDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_registration',password:'fixture_registration_only',ciFixture:true});
let allow=true;
let calls=0;
const core=maakStatusHttpCore({config,portalOrigin:origin,db,allowRequest:async()=>allow,
 // Synthetic proof only. The production factory always uses Supabase.
 verifieerPortalToken:async token=>{
  calls++;
  if(token==='fixture.pending')return {issuer:config.portalIssuer,subject:'http-pending',emailVerified:true};
  if(token==='fixture.approved')return {issuer:config.portalIssuer,subject:'http-approved',emailVerified:true};
  if(token==='fixture.revoked')return {issuer:config.portalIssuer,subject:'http-revoked',emailVerified:true};
  if(token==='fixture.crm')return {issuer:config.crmIssuer,subject:'http-crm',emailVerified:true};
  return null;
 }});
const server=createStatusHttpServer({handler:core,origin});
try{
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 const path='/api/portal/account/status';
 const call=(token='fixture.pending',o=origin,url=path)=>fetch(base+url,{method:'POST',headers:{Origin:o,Authorization:'Bearer '+token}});
 assert.equal((await call('fixture.pending',origin,'/api/crm/relaties')).status,404);
 assert.equal((await call('fixture.pending','https://other.example.invalid')).status,403);
 assert.equal((await fetch(base+path,{method:'POST',headers:{Origin:origin}})).status,401);
 assert.equal(calls,0);
 allow=false;assert.equal((await call()).status,429);assert.equal(calls,0);allow=true;
 assert.equal((await call('fixture.invalid')).status,401);
 assert.equal((await call('fixture.crm')).status,401);
 for(const [token,status,toegang] of [['fixture.pending','in_beoordeling',false],['fixture.approved','goedgekeurd',true],['fixture.revoked','ingetrokken',false],['fixture.pending','in_beoordeling',false]]){
  const r=await call(token);assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await r.json(),{ok:true,status,toegang});
 }
 assert.equal((await fetch(base+path,{method:'POST',headers:{Origin:origin,Authorization:'Bearer fixture.pending'},body:'{}'})).status,400);
 console.log('PASS: real loopback HTTP to restricted PostgreSQL status service (synthetic identity)');
}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await db.close();}
