// Execute the actual edge handler with in-memory fixture transport.
// No network, hosted tokens, deployment or real data.
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import ts from 'typescript';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const base=resolve(root,'supabase/functions/bito-ical-feed');
const source=readFileSync(resolve(base,'index.ts'),'utf8');
const dedup=readFileSync(resolve(base,'viewing-dedup.ts'),'utf8');
const code=ts.transpileModule(source.replace(/^import .*$/gm,'')+'\n'+dedup.replace(/^export /gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
const date='2090-07-04';
const fixture={
 feed_tokens:[{id:'token-row',token:'fictieve-testtoken-123',gebruiker_id:'u1',ingetrokken_op:null}],
 deals:[{id:'same',object_id:'o1',relatie_id:'r1',bezichtiging_gepland:date,bezichtiging_tijd:'10:30:00',soft_deleted_at:null},{id:'different',object_id:'o1',relatie_id:'r1',bezichtiging_gepland:'2090-07-05',bezichtiging_tijd:'10:30:00',soft_deleted_at:null}],
 taken:[],object_pipeline:[{id:'p1',object_id:'o1',relatie_id:'r1',bezichtiging_datum:date,soft_deleted_at:null}],
 relaties:[{id:'r1',bedrijfsnaam:'Fictieve koper',soft_deleted_at:null,nda_datum:null}],
 vastgoedkansen:[],objecten:[{id:'o1',objectnaam:'Fictief object'}],relatie_contactpersonen:[],
 bezichtigingen:[{id:'v1',object_pipeline_id:'p1',gepland_op:date+'T08:30:00Z',status:'gepland'}],
};
function harness({enabled=true,allowed=true,revoked=false,failViewings=false}={}){
 let handler;const calls=[];const rows=structuredClone(fixture);
 if(revoked)rows.feed_tokens[0].ingetrokken_op='2090-01-01';
 function from(table){
  calls.push(table);let data=[...(rows[table]??[])];let single=false;
  const q={select(){return q},update(){return q},eq(k,v){data=data.filter(x=>x[k]===v);return q},is(k,v){data=data.filter(x=>(x[k]??null)===v);return q},gte(k,v){data=data.filter(x=>x[k]!=null&&x[k]>=v);return q},in(k,values){data=data.filter(x=>values.includes(x[k]));return q},not(k,op,v){if(op==='is')data=data.filter(x=>(x[k]??null)!==v);return q},or(){return q},order(){return q},range(a,b){data=data.slice(a,b+1);return q},maybeSingle(){single=true;return q},then(ok,err){return Promise.resolve({data:single?(data[0]??null):data,error:table==='bezichtigingen'&&failViewings?{message:'fixture error'}:null}).then(ok,err)}};
  return q;
 }
 const context={console,URL,Request,Response,Date,Intl,Map,Set,encodeURIComponent,
  createClient:()=>({from,rpc:async(name,args)=>{assert.equal(name,'is_intern_gebruiker');assert.equal(args._user_id,'u1');return {data:allowed,error:null}}}),
  Deno:{env:{get:k=>k==='CRM_BEZICHTIGINGEN_V1'?(enabled?'true':'false'):k==='APP_BASE_URL'?'https://example.invalid':undefined},serve:f=>{handler=f}}
 };
 vm.runInNewContext(code,context,{filename:'isolated-edge-handler.js'});
 return {rows,calls,request:()=>handler(new Request('https://example.invalid/feed?token=fictieve-testtoken-123'))};
}
const good=harness();let response=await good.request();assert.equal(response.status,200);let ics=await response.text();
assert.ok(ics.includes('UID:crm-bezichtiging-v1-v1@bitovastgoed.nl'));
assert.ok(!ics.includes('UID:bezichtiging-same@'));
assert.ok(!ics.includes('UID:pipeline-bezichtiging-p1@'));
assert.ok(ics.includes('UID:bezichtiging-different@'));
assert.ok(ics.includes('DTSTART:20900704T083000Z')&&ics.includes('DTEND:20900704T093000Z'));
good.rows.bezichtigingen[0].gepland_op='2090-07-06T09:30:00Z';
ics=await (await good.request()).text();assert.ok(ics.includes('UID:crm-bezichtiging-v1-v1@')&&ics.includes('DTSTART:20900706T093000Z'));
good.rows.bezichtigingen[0].status='geannuleerd';
ics=await (await good.request()).text();assert.ok(ics.split('END:VEVENT').find(v=>v.includes('UID:crm-bezichtiging-v1-v1@'))?.includes('STATUS:CANCELLED'));
const off=harness({enabled:false});ics=await (await off.request()).text();assert.ok(!off.calls.includes('bezichtigingen'));assert.ok(ics.includes('UID:bezichtiging-same@')&&!ics.includes('UID:crm-bezichtiging-v1-'));
const denied=harness({allowed:false});assert.equal((await denied.request()).status,403);assert.ok(!denied.calls.includes('bezichtigingen'));
const revoked=harness({revoked:true});assert.equal((await revoked.request()).status,401);assert.ok(!revoked.calls.includes('bezichtigingen'));
assert.equal((await harness({failViewings:true}).request()).status,503);
console.log('PASS: actual agenda handler with simulated database transport: role, revoked token, flag, canonical UID, local duration, deduplication, separate legacy appointments, reschedule, cancellation and query error. No network.');
