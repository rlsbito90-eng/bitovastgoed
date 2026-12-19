import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTransactionHandler} from './handler.mjs';
import {createWireRepository} from './repository.mjs';

const root='https://crm.invalid/api/crm/transacties/v1';
const ID=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const actor=ID(1),tx=ID(2),bid=ID(3),deal=ID(4),object=ID(5),relation=ID(6),req=ID(7),signer=ID(8);
const source={bid_id:bid,deal_id:deal,object_id:object,relation_id:relation,amount:'100000',accepted_at:'2025-01-01T10:00:00.123456+00:00'};
const start={...source,request_id:req,evidence:'Verified accepted bid'};
const old={revision:0,request_id:req,action:'create_draft',subject_id:ID(9),occurred_at:'2025-01-01T10:00:00.000Z',evidence:'Verified',data:{}};
const get=(path,token='admin.token')=>new Request(root+path,{headers:{Authorization:'Bearer '+token}});
const post=(path,payload,token='admin.token')=>new Request(root+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload)});
function make(extra={}){
 const calls=[];const handle=createTransactionHandler({enabled:true,verifySession:async token=>({actorId:actor,crmAccess:true,isAdmin:token==='admin.token'}),repository:{
  async startCandidates(a,d){calls.push(['candidates',a,d]);return {schema_version:1,deal_id:d,items:[{...source,object_name:'Fixture',buyer_name:'Fixture buyer'}]};},
  async start(a,b){calls.push(['start',a,b]);return {schema_version:1,transaction_id:tx,request_id:b.requestId,outcome:'created'};},
  async signing(a,b,c){calls.push(['signing',a,b,c]);return {schema_version:1,transaction_id:b,request_id:c.requestId,revision:c.revision+1};},
  ...extra
 }});
 return {calls,handle};
}
test('admin-only candidate selection and start',async()=>{
 const {calls,handle}=make();assert.equal((await handle(get('/start?deal_id='+deal,'employee.token'))).status,403);
 assert.equal((await handle(post('/start',start,'employee.token'))).status,403);assert.equal(calls.length,0);
 assert.equal((await handle(get('/start?deal_id='+deal))).status,200);
 assert.equal((await handle(post('/start',start))).status,200);
 assert.deepEqual(calls[0],['candidates',actor,deal]);
 assert.deepEqual(calls[1],['start',actor,{bidId:bid,dealId:deal,objectId:object,relationId:relation,amount:'100000',acceptedAt:source.accepted_at,requestId:req,evidence:start.evidence}]);
});
test('reject start with changed payload shape, invalid money or timestamps',async()=>{
 const {calls,handle}=make();
 for(const x of [{...start,actor_id:actor},{...start,amount:100000},{...start,amount:'-100'},{...start,accepted_at:'2025-02-31T10:00:00.000Z'},{...start,accepted_at:'2999-01-01T00:00:00.000Z'},{...start,evidence:' '}])assert.equal((await handle(post('/start',x))).status,400);
 assert.equal((await handle(get('/start?deal_id='+deal+'&actor_id='+actor))).status,400);
 assert.equal(calls.length,0);
});
test('start cannot accept cross-deal list or wrong receipt',async()=>{
 const {handle}=make({startCandidates:async()=>({schema_version:1,deal_id:deal,items:[{...source,deal_id:ID(25),object_name:'Fixture',buyer_name:'Fixture'}]}),start:async()=>({schema_version:1,transaction_id:tx,request_id:ID(45),outcome:'created'})});
 assert.equal((await handle(get('/start?deal_id='+deal))).status,503);
 assert.equal((await handle(post('/start',start))).status,503);
});
test('stale accepted bid safe conflict',async()=>{
 const {handle}=make({start:async()=>{throw Object.assign(new Error('private data'),{code:'40001'});}});
 const response=await handle(post('/start',start));assert.equal(response.status,409);assert.doesNotMatch(await response.text(),/private/);
});
test('all signing actions go only to bounded signing port',async()=>{
 const {calls,handle}=make();
 const commands=[old,{...old,action:'add_party',data:{role:'buyer',legal_name:'Actual buyer',capacity:'unknown'}},{...old,action:'set_draft_signer',subject_id:signer,data:{contract_id:old.subject_id,party_id:relation,name:'Signer',signing_order:1,required:true}},{...old,action:'register_sent',data:{method:'manual',signature_deadline_date:'2025-01-02'}},{...old,action:'review_authority',data:{status:'verified'}},{...old,action:'confirm_signature',subject_id:signer},{...old,action:'confirm_contract'}];
 for(const c of commands)assert.equal((await handle(post('/'+tx+'/command',c))).status,200);
 assert.ok(calls.every(c=>c[0]==='signing'&&c[1]===actor&&c[2]===tx));
});
test('rejects invalid signing inputs, never dispatch or payment',async()=>{
 const {calls,handle}=make();
 for(const c of [{...old,action:'add_party',data:{role:'buyer',legal_name:'Name',capacity:'unknown',relation_id:relation}},{...old,action:'register_sent',data:{method:'manual',signature_deadline_date:'2025-02-31'}},{...old,action:'confirm_signature',data:{actor_id:actor}},{...old,action:'record_payment'}])assert.equal((await handle(post('/'+tx+'/command',c))).status,400);
 assert.equal(calls.length,0);
});
test('new repository calls are parameterized; false session result stays false',async()=>{
 const calls=[];const rr=createWireRepository(async(sql,params)=>{calls.push({sql,params});return {rows:[{payload:false}]};});
 assert.equal(await rr.sessionPresent(actor,req),false);await rr.startCandidates(actor,deal);
 await rr.start(actor,{bidId:bid,dealId:deal,objectId:object,relationId:relation,amount:'100000',acceptedAt:source.accepted_at,requestId:req,evidence:"x';select 1;"});
 await rr.signing(actor,tx,{revision:0,requestId:req,action:'create_draft',subjectId:signer,occurredAt:old.occurred_at,evidence:"x';select 1;",data:{}});
 assert.ok(calls.every(c=>!c.sql.includes("x';")));assert.equal(calls[2].params[8],"x';select 1;");
});
