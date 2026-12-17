// @vitest-environment node
import {describe,it} from 'vitest';
import assert from 'node:assert/strict';
import {createAccountStatusAvailabilityDiagnostic} from '../../../../connect-hosting/account-status-availability-diagnostic.ts';
const req=(path='/api/portal/account/status',method='POST')=>new Request('https://portal.example.invalid'+path,{method,headers:{Authorization:'Bearer isolated-marker'}});
const unavailable=()=>new Response('unchanged',{status:503,headers:{'Cache-Control':'private, no-store'}});
describe('coarse server-only account status response diagnostics',()=>{
 it('logs a pre-application 503 and returns the original response',async()=>{
  const events:string[]=[];const d=createAccountStatusAvailabilityDiagnostic({report:s=>{events.push(s)}});
  const response=unavailable();let called=0;
  const got=await d.observe(req(),async()=>{called++;return response});
  assert.equal(got,response);assert.equal(called,1);assert.deepEqual(events,['before_application']);
  assert.equal(await got.text(),'unchanged');assert.equal(got.headers.get('Cache-Control'),'private, no-store');
 });
 it('differentiates application 503 and throttles each stage independently',async()=>{
  const events:string[]=[];let time=10;const d=createAccountStatusAvailabilityDiagnostic({now:()=>time,report:s=>{events.push(s)}});
  await d.observe(req(),async()=>unavailable());
  await d.observe(req(),async()=>unavailable());
  await d.observe(req(),async r=>{d.markApplicationReached(r);return unavailable()});
  await d.observe(req(),async r=>{d.markApplicationReached(r);return unavailable()});
  time+=30_000;await d.observe(req(),async()=>unavailable());
  assert.deepEqual(events,['before_application','application','before_application']);
 });
 it('ignores unrelated routes, methods and non-503 responses',async()=>{
  const events:string[]=[];const d=createAccountStatusAvailabilityDiagnostic({report:s=>{events.push(s)}});
  await d.observe(req('/api/portal/other'),async()=>unavailable());
  await d.observe(req('/api/portal/account/status','GET'),async()=>unavailable());
  for(const status of [200,401,403,429])await d.observe(req(),async()=>new Response(null,{status}));
  assert.deepEqual(events,[]);
 });
 it('preserves the original result if a diagnostic callback throws',async()=>{
  const d=createAccountStatusAvailabilityDiagnostic({report:()=>{throw Error('diagnostic sink failure')}});
  const response=unavailable();assert.equal(await d.observe(req(),async()=>response),response);
 });
 it('never retries or turns a thrown handler error into a successful response',async()=>{
  const events:string[]=[];let called=0;const d=createAccountStatusAvailabilityDiagnostic({report:s=>{events.push(s)}});
  await assert.rejects(d.observe(req(),async()=>{called++;throw Error('isolated handler failure')}),/isolated handler failure/);
  assert.equal(called,1);assert.deepEqual(events,[]);
 });
});
