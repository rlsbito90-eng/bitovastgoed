import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {createBoundedMediaPreparer} from './bounded-media-preparer.mjs';
const png=Buffer.from('89504e470d0a1a0a00000000','hex');
const jpg=Buffer.from('ffd8ff0000000000','hex');
const pdf=Buffer.from('%PDF-1.7\n');
const digest=b=>createHash('sha256').update(b).digest('hex');
const input=(source='foto',kind='foto',bytes=png)=>({source,kind,bytes,sha256:digest(bytes)});
const handle=(chunks,{exit=0,destroy=async()=>true}={})=>({output:(async function*(){yield* chunks;})(),wait:async()=>exit,destroy});
test('passes only fixed operation and bounded bytes, and confirms cleanup',async()=>{
 let cleaned=0;
 const prepare=createBoundedMediaPreparer({start:async request=>{
  assert.deepEqual(Object.keys(request).sort(),['bytes','deadlineMs','operation','signal']);
  assert.equal(request.operation,'image-photo');
  assert.deepEqual(request.bytes,png);
  return handle([jpg.subarray(0,3),jpg.subarray(3)],{destroy:async()=>{cleaned++;return true;}});
 }});
 assert.equal((await prepare(input())).mime,'image/jpeg');
 assert.equal(cleaned,1);
});
test('rejects invalid input without opening worker',async()=>{
 let started=0;
 const prepare=createBoundedMediaPreparer({start:async()=>{started++;return handle([png]);}});
 for(const item of [{...input(),sha256:'bad'},input('other','foto'),input('document','foto'),input('foto','foto',Buffer.alloc(7)),input('foto','foto',Buffer.alloc(20*1024*1024+1))])await assert.rejects(prepare(item));
 assert.equal(started,0);
});
test('format, exit and output caps fail closed, including JPEG floor plans',async()=>{
 for(const [item,output,exit] of [[input('document','document',pdf),[png],0],[input('foto','plattegrond'),[jpg],0],[input(),[png],1],[input(),[Buffer.alloc(20*1024*1024),Buffer.from('x')],0]]){
  let cleaned=0;
  const prepare=createBoundedMediaPreparer({start:async()=>handle(output,{exit,destroy:async()=>{cleaned++;return true;}})});
  await assert.rejects(prepare(item));
  assert.equal(cleaned,1);
 }
 const prepare=createBoundedMediaPreparer({start:async()=>handle([pdf])});
 assert.equal((await prepare(input('document','document',pdf))).mime,'application/pdf');
});
test('one active task, timeout abort, confirmed termination',async()=>{
 let signal,cleaned=0;
 const prepare=createBoundedMediaPreparer({timeoutMs:30,start:async r=>{
  signal=r.signal;
  return {output:(async function*(){await new Promise(resolve=>r.signal.addEventListener('abort',resolve,{once:true}));yield png;})(),wait:async()=>0,destroy:async()=>{cleaned++;return true;}};
 }});
 const pending=prepare(input());
 await assert.rejects(prepare(input()),/busy/);
 await assert.rejects(pending,/deadline/);
 assert.equal(signal.aborted,true);
 assert.equal(cleaned,1);
});
test('unconfirmed termination quarantines broker even after valid output',async()=>{
 let starts=0;
 const prepare=createBoundedMediaPreparer({start:async()=>{starts++;return handle([png],{destroy:async()=>false});}});
 await assert.rejects(prepare(input()),/quarantined/);
 await assert.rejects(prepare(input()),/quarantined/);
 assert.equal(starts,1);
});
test('worker cleanup deadline quarantines broker',async()=>{
 const prepare=createBoundedMediaPreparer({cleanupMs:20,start:async()=>handle([png],{destroy:()=>new Promise(()=>{})})});
 await assert.rejects(prepare(input()),/quarantined/);
 await assert.rejects(prepare(input()),/quarantined/);
});
