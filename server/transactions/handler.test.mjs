import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTransactionHandler} from './handler.mjs';
import {createWireRepository} from './repository.mjs';

const root='https://crm.invalid/api/crm/transacties/v1';
const actor='10000000-0000-4000-8000-000000000001',tx='10000000-0000-4000-8000-000000000002',other='10000000-0000-4000-8000-000000000003',object='10000000-0000-4000-8000-000000000004',deal='10000000-0000-4000-8000-000000000005',req='10000000-0000-4000-8000-000000000006';
const body={revision:3,request_id:req,action:'confirm_condition',subject_id:other,occurred_at:'2025-01-01T10:00:00.000Z',evidence:'Verified',data:{status:'satisfied'}};
const get=(path,token='valid.token')=>new Request(root+path,{headers:token?{Authorization:'Bearer '+token}:{}});
const post=(payload=body,token='valid.token')=>new Request(root+'/'+tx+'/command',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload)});
function make(overrides={}){
 const calls=[];
 const repository={
  async list(a,b){calls.push(['list',a,b]);return {schema_version:1,items:[],next_cursor:null};},
  async snapshot(a,b){calls.push(['read',a,b]);return {schema_version:1,transaction:{id:b,object_id:object,deal_id:deal,revision:3},status:{transaction_id:b,object_id:object,deal_id:deal,revision:3},capabilities:{can_write:true}};},
  async command(a,b,c){calls.push(['command',a,b,c]);return {schema_version:1,transaction_id:b,request_id:c.requestId,revision:c.revision+1};}
 };
 const handle=createTransactionHandler({enabled:true,verifySession:async token=>token==='valid.token'?{actorId:actor,crmAccess:true}:token==='denied.token'?{actorId:actor,crmAccess:false}:null,repository,...overrides});
 return {handle,calls};
}
test('disabled by default, no authentication or database call',async()=>{
 const handle=createTransactionHandler({verifySession:()=>assert.fail()});
 assert.equal((await handle(get('/list'))).status,503);
});
test('authenticated session and current CRM access required',async()=>{
 const {handle,calls}=make();
 assert.equal((await handle(get('/list',''))).status,401);
 assert.equal((await handle(get('/list','invalid.token'))).status,401);
 assert.equal((await handle(get('/list','denied.token'))).status,403);
 assert.equal(calls.length,0);
});
test('actor comes only from verified session; list args bounded and no cache',async()=>{
 const {handle,calls}=make();
 const response=await handle(get('/list?object_id='+object+'&phase=agreed&q=Alpha&limit=5'));
 assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);
 assert.deepEqual(calls[0],['list',actor,{objectId:object,dealId:null,phase:'agreed',search:'Alpha',cursor:null,limit:5}]);
});
test('rejects actor arguments, bad filter, duplicate query key, invalid limit and cursor',async()=>{
 const {handle,calls}=make();
 for(const path of ['/list?actor_id='+other,'/list?phase=bad','/list?q=a&q=b','/list?limit=51','/list?cursor=unknown']){
  assert.equal((await handle(get(path))).status,400);
 }
 assert.equal(calls.length,0);
});
test('path and method validation',async()=>{
 const {handle,calls}=make();
 for(const path of ['/wrong','/'+tx+'/extra','/'+tx+'/command/','/'+tx+'?actor_id='+other])assert.ok([400,404].includes((await handle(get(path))).status));
 assert.equal((await handle(get('/'+tx+'/command'))).status,405);
 assert.equal(calls.length,0);
});
test('snapshot rejects cross-dossier response',async()=>{
 const {handle}=make({repository:{snapshot:async()=>({schema_version:1,transaction:{id:other},status:{transaction_id:other}})}});
 assert.equal((await handle(get('/'+tx))).status,503);
});
test('list rejects out-of-filter and invalid cursor response',async()=>{
 const item={transaction_id:tx,object_id:other,deal_id:deal,phase:'agreed'};
 const {handle}=make({repository:{list:async()=>({schema_version:1,items:[item],next_cursor:object})}});
 assert.equal((await handle(get('/list?object_id='+object))).status,503);
 assert.equal((await handle(get('/list'))).status,503);
});
test('operator command is exact, correlated, and verified actor is used',async()=>{
 const {handle,calls}=make();const response=await handle(post());
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{schema_version:1,transaction_id:tx,request_id:req,revision:4});
 assert.deepEqual(calls[0],['command',actor,tx,{revision:3,requestId:req,action:'confirm_condition',subjectId:other,occurredAt:body.occurred_at,evidence:'Verified',data:{status:'satisfied'}}]);
});
test('rejects unapproved action, extra actor, invalid evidence and timestamp, future event, alternative outcome',async()=>{
 const {handle,calls}=make();
 for(const value of [
  {...body,action:'record_payment'},{...body,actor_id:other},{...body,data:{status:'waived'}},
  {...body,evidence:' '},{...body,evidence:'x'.repeat(1001)},{...body,occurred_at:'2025-02-31T12:00:00.000Z'},
  {...body,occurred_at:'2999-01-01T00:00:00.000Z'},{...body,revision:1.2}
 ])assert.equal((await handle(post(value))).status,400);
 assert.equal(calls.length,0);
});
test('oversized body rejected before repository call',async()=>{
 const {handle,calls}=make();
 assert.equal((await handle(post({...body,evidence:'x'.repeat(9000)}))).status,400);
 assert.equal(calls.length,0);
});
test('safe errors, no raw private error or payload',async()=>{
 for(const [err,expected] of [[Object.assign(new Error('secret'),{code:'42501'}),403],[new Error('stale or inactive transaction'),409],[new Error('secret db detail'),503]]){
  const {handle}=make({repository:{command:async()=>{throw err;}}});const res=await handle(post());assert.equal(res.status,expected);assert.doesNotMatch(await res.text(),/secret|stale/);
 }
});
test('wrong receipt cannot signal success',async()=>{
 const {handle}=make({repository:{command:async()=>({schema_version:1,transaction_id:tx,request_id:other,revision:4})}});
 assert.equal((await handle(post())).status,503);
});
test('DB calls parameterized; search and evidence cannot become SQL',async()=>{
 const calls=[];const repository=createWireRepository(async(sql,params)=>{calls.push({sql,params});return {rows:[{payload:{ok:true}}]};});
 const hostile="a'; select 1; --";
 await repository.list(actor,{objectId:null,dealId:null,phase:null,search:hostile,cursor:null,limit:25});
 await repository.snapshot(actor,tx);
 await repository.command(actor,tx,{revision:3,requestId:req,action:'resolve_issue',subjectId:other,occurredAt:body.occurred_at,evidence:hostile,data:{}});
 assert.equal(calls.length,3);assert.ok(calls.every(c=>!c.sql.includes(hostile)));assert.equal(calls[0].params[4],hostile);assert.equal(calls[2].params[7],hostile);
});
