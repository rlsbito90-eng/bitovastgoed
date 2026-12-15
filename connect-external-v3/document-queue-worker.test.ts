import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {QUEUE_SQL,runScanBatch,runTransferBatch,makeDocumentCycle} from './document-queue-worker.ts';
import {FILE_WORK_SQL} from './intake-file-worker.ts';
const id='de000000-0000-4000-8000-000000000001';
const id2='de000000-0000-4000-8000-000000000002';
const path='de000000-0000-4000-8000-000000000003/documenten/connect_'+id+'.pdf';
const bytes=Buffer.from('%PDF-1.7\nfixture');
const digest=createHash('sha256').update(bytes).digest('hex');
const work={data:bytes,digest,mime:'application/pdf'};
function port(lane,items,handler){
 return {async query(sql,values){
  if(sql===QUEUE_SQL[lane]){assert.deepEqual(values,[]);return {rows:items};}
  return {rows:await handler(sql,values)};
 },async close(){}};
}
test('empty queue never fetches a document',async()=>{
 const db=port('scan',[],()=>assert.fail('work not expected'));
 assert.equal((await runScanBatch(db)).selected,0);
});
test('queue rejects unexpected fields and duplicate identifiers before work',async()=>{
 for(const items of [[{file_id:id,secret:'x'}],[{file_id:id},{file_id:id}],Array.from({length:11},()=>({file_id:id}))]){
  await assert.rejects(runScanBatch(port('scan',items,()=>assert.fail('work not expected'))));
 }
});
test('scan verdict recorded only for exact bytes and ID',async()=>{
 let recorded=0;
 const db=port('scan',[{file_id:id}],async(sql,args)=>{
  if(sql===FILE_WORK_SQL.scan){assert.deepEqual(args,[id]);return [work];}
  assert.equal(sql,FILE_WORK_SQL.record);assert.deepEqual(args,[id,digest,'blocked','clamav']);recorded++;return [{result:true}];
 });
 const report=await runScanBatch(db,undefined,async data=>{assert.deepEqual(Buffer.from(data),bytes);return {verdict:'blocked',engine:'clamav'}});
 assert.equal(report.blocked,1);assert.equal(recorded,1);assert.equal(report.failed,0);
});
test('worker continues to the next file and never logs document details',async()=>{
 const db=port('scan',[{file_id:id},{file_id:id2}],async(sql,args)=>{
  if(sql===FILE_WORK_SQL.scan){if(args[0]===id)throw Error('private error');return [work];}
  return [{result:true}];
 });
 const report=await runScanBatch(db,undefined,async()=>({verdict:'error',engine:'offline'}));
 assert.equal(report.failed,1);assert.equal(report.scanErrors,1);assert.ok(!JSON.stringify(report).includes(id));
});
test('transfer lease is path-bound, verified, finalized and released',async()=>{
 let finalized=0,closed=0,written=0;
 const db=port('transfer',[{file_id:id}],async(sql,args)=>{
  if(sql===FILE_WORK_SQL.transfer)return [{...work,path}];
  assert.equal(sql,FILE_WORK_SQL.complete);assert.deepEqual(args,[id,digest,path]);finalized++;return [{result:id2}];
 });
 const report=await runTransferBatch(db,async scope=>{
  assert.ok(Object.isFrozen(scope));assert.deepEqual(scope,{fileId:id,path,digest,mime:work.mime,size:bytes.length});
  return {storage:{async putIfAbsent(p,data,mime){assert.equal(p,path);assert.deepEqual(Buffer.from(data),bytes);assert.equal(mime,work.mime);written++;},async read(p){assert.equal(p,path);return bytes;}},async close(){closed++;}};
 });
 assert.equal(report.processed,1);assert.equal(written,1);assert.equal(finalized,1);assert.equal(closed,1);
});
test('readback mismatch never creates a CRM document; lease released',async()=>{
 let closed=0;
 const db=port('transfer',[{file_id:id}],async(sql)=>{
  assert.equal(sql,FILE_WORK_SQL.transfer);return [{...work,path}];
 });
 const report=await runTransferBatch(db,async()=>({storage:{async putIfAbsent(){},async read(){return Buffer.from('incorrect contents');}},async close(){closed++;}}));
 assert.equal(report.failed,1);assert.equal(report.processed,0);assert.equal(closed,1);
});
test('cycle rejects overlapping invocations and resets after completion',async()=>{
 let release;
 const first=new Promise(resolve=>{release=resolve;});
 const cycle=makeDocumentCycle(()=>first);
 const pending=cycle();await assert.rejects(cycle());release({selected:0});await pending;await cycle();
});
