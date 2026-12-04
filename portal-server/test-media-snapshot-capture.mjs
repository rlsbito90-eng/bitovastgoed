import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createMediaSnapshotCapture} from './media-snapshot-capture.mjs';
const objectId='00000000-0000-4000-8000-000000000001',sourceId='00000000-0000-4000-8000-000000000002',intakeId='00000000-0000-4000-8000-000000000003';
const raw=Buffer.from('synthetic source bytes only');
const sourceVersion='2026-01-01T00:00:00.000Z';
const command={objectId,source:'document',sourceId,sourceVersion};
const intake={intakeId,objectId,source:'document',sourceId,descriptor:{path:objectId+'/documenten/fixture.pdf',kind:'document',bytes:raw.length,sourceVersion},sha256:createHash('sha256').update(raw).digest('hex')};
function setup({lookup=async()=>intake,read=async()=>Buffer.from(raw),corrupt=false,deny=false}={}){
 const files=new Map(),calls=[];
 let committed=null;
 const storage={from(name){assert.equal(name,'bito-connect-ci-capture');return {
  async upload(path,data,opts){calls.push('upload');assert.equal(opts.upsert,false);assert.equal(files.has(path),false);files.set(path,corrupt?Buffer.alloc(data.length):Buffer.from(data));return {data:{path},error:null};},
  async download(path){calls.push('download');const data=files.get(path);return data?{data:new Blob([data]),error:null}:{error:{message:'not found'}};}
 };}};
 const capture=createMediaSnapshotCapture({storage,bucket:'bito-connect-ci-capture',resolveIntake:lookup,readOriginal:read,register:async row=>{
  calls.push('register');assert.equal(row.intakeId,intakeId);assert.equal(row.sourceVersion,sourceVersion);
  if(deny)throw Error('Intake withdrawn');
  if(!committed){const {sourceVersion:version,...rest}=row;committed=rest;}
  return committed;
 }});
 return {capture,files,calls};
}
test('capture verifies prior intake, never overwrites, and returns same committed registry on replay',async()=>{
 const s=setup();
 const first=await s.capture(command);
 const second=await s.capture(command);
 assert.deepEqual(first,second);
 assert.equal(first.sha256,intake.sha256);
 assert.deepEqual(s.calls,['upload','download','register','upload','download','register','download']);
 assert.equal(s.files.size,2,'Unreferenced retry snapshot requires explicit GC');
});
test('unknown, mismatched and stale source cannot upload',async()=>{
 for(const s of [
  setup({lookup:async()=>null}),
  setup({lookup:async()=>({...intake,sourceId:objectId})}),
  setup({lookup:async()=>({...intake,descriptor:{...intake.descriptor,path:sourceId+'/documenten/fixture.pdf'}})}),
  setup({lookup:async()=>({...intake,descriptor:{...intake.descriptor,sourceVersion:'2025-01-01'}})}),
  setup({read:async()=>Buffer.alloc(raw.length)})
 ]){
  await assert.rejects(s.capture(command));assert.deepEqual(s.calls,[]);
 }
});
test('failed storage readback or withdrawn intake never returns a binding',async()=>{
 const corrupt=setup({corrupt:true});await assert.rejects(corrupt.capture(command),/digest mismatch/);assert.deepEqual(corrupt.calls,['upload','download']);
 const denied=setup({deny:true});await assert.rejects(denied.capture(command),/withdrawn/);assert.deepEqual(denied.calls,['upload','download','register']);
});
