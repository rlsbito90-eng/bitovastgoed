// @vitest-environment node
// Isolated in-memory tests: never use credentials, a database or a network.
import {describe,it} from 'vitest';
import assert from 'node:assert/strict';
import {maakStatusHttpCore} from './statusHttpCore.ts';
import type {AccountStatusUnavailableCategory} from './accountStatusDb.ts';
const issuer='https://'+'a'.repeat(20)+'.supabase.co/auth/v1';
const origin='https://portal.example.invalid';
const config={enabled:true,portalIssuer:issuer,crmIssuer:'https://'+'b'.repeat(20)+'.supabase.co/auth/v1'};
const identity={issuer,subject:'isolated-subject',emailVerified:true};
const secretMarker='never-log-this-isolated-marker';
const request=(method='POST',requestOrigin=origin,token='a.b.c')=>new Request(origin+'/api/portal/account/status',{method,headers:{Origin:requestOrigin,Authorization:'Bearer '+token}});
function fixture(overrides:Partial<Parameters<typeof maakStatusHttpCore>[0]>={}){
 const reports:AccountStatusUnavailableCategory[]=[];
 let calls=0;
 const handler=maakStatusHttpCore({
  config,portalOrigin:origin,allowRequest:async()=>true,verifieerPortalToken:async()=>identity,
  db:{query:async()=>{calls++;return {rows:[{status:'in_beoordeling',toegang:false}]}}},
  reportUnavailable:category=>{reports.push(category)},...overrides
 });
 return {handler,reports,calls:()=>calls};
}
async function unavailable(r:Response){
 assert.equal(r.status,503);
 assert.deepEqual(await r.json(),{ok:false,reden:'niet_beschikbaar'});
 assert.equal(r.headers.get('Cache-Control'),'private, no-store');
}
describe('account status internal diagnostics without public response changes',()=>{
 it('logs configuration failures without querying the database',async()=>{
  const f=fixture({config:{...config,enabled:false}});await unavailable(await f.handler(request()));assert.deepEqual(f.reports,['configuration']);assert.equal(f.calls(),0);
 });
 it('logs a failed verifier with no sensitive error data',async()=>{
  const f=fixture({verifieerPortalToken:async()=>{throw Error(secretMarker)}});await unavailable(await f.handler(request()));assert.deepEqual(f.reports,['identity_verification']);assert.equal(f.calls(),0);
 });
 it('logs a failed status query with no sensitive error data',async()=>{
  const f=fixture({db:{query:async()=>{throw Error(secretMarker)}}});await unavailable(await f.handler(request()));assert.deepEqual(f.reports,['status_query']);
 });
 it('classifies invalid database result without exposing contents',async()=>{
  const f=fixture({db:{query:async()=>({rows:[{status:secretMarker,toegang:true}]})}});await unavailable(await f.handler(request()));assert.deepEqual(f.reports,['status_result']);
 });
 it('does not treat a failed live access decision as approval',async()=>{
  const f=fixture({db:{query:async()=>({rows:[{status:'goedgekeurd',toegang:true}]})},controleerActueleToegang:async()=>{throw Error(secretMarker)}});await unavailable(await f.handler(request()));assert.deepEqual(f.reports,['access_decision']);
 });
 it('logs a thrown request check without querying the database',async()=>{
  const f=fixture({allowRequest:async()=>{throw Error(secretMarker)}});await unavailable(await f.handler(request()));assert.deepEqual(f.reports,['request_processing']);assert.equal(f.calls(),0);
 });
 it('does not log ordinary access denials or call the database',async()=>{
  const f=fixture({verifieerPortalToken:async()=>null});assert.equal((await f.handler(request())).status,401);assert.equal((await f.handler(request('GET'))).status,405);assert.equal((await f.handler(request('POST','https://foreign.example.invalid'))).status,403);assert.deepEqual(f.reports,[]);assert.equal(f.calls(),0);
 });
 it('does not log a successful pending status or change it',async()=>{
  const f=fixture();const r=await f.handler(request());assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,status:'in_beoordeling',toegang:false});assert.deepEqual(f.reports,[]);
 });
 it('preserves fail-closed behavior if the diagnostic sink throws',async()=>{
  const f=fixture({db:{query:async()=>{throw Error(secretMarker)}},reportUnavailable:()=>{throw Error('sink failed')}});await unavailable(await f.handler(request()));
 });
 it('only writes a fixed event name and fixed category to the default log',async()=>{
  const values:unknown[][]=[];
  const old=console.warn;console.warn=(...args:unknown[])=>{values.push(args)};
  try{
   const f=fixture({db:{query:async()=>{throw Error(secretMarker)}},reportUnavailable:undefined});await unavailable(await f.handler(request()));
   assert.deepEqual(values,[['[bito-connect] account_status_unavailable','status_query']]);
  }finally{console.warn=old;}
 });
});
