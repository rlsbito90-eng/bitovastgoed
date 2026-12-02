import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createFreshMediaWorker,MEDIA_SOURCE_SQL,MEDIA_STORE_SQL} from './fresh-media-worker.mjs';
import {assertFreshStagingQuery} from './fresh-staging-db.mjs';
const actor='00000000-0000-4000-8000-000000000001',objectId='00000000-0000-4000-8000-000000000013',publicationId='00000000-0000-4000-8000-000000000014',sourceId='00000000-0000-4000-8000-000000000099';
const args={actor,objectId,publicationId,revision:6,source:'foto',sourceId};
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY1sAAAAASUVORK5CYII=','base64');
const sha=b=>createHash('sha256').update(b).digest('hex');
const descriptor={path:objectId+'/fotos/fixture.png',kind:'foto',bytes:image.length,sourceVersion:'2026-01-01T00:00:00.000Z'};
function setup({source=descriptor,read,validate}={}){
 const calls=[];
 const db={async query(sql,values){assertFreshStagingQuery('media',sql,values);calls.push({sql,values});return {rows:[{result:sql===MEDIA_SOURCE_SQL?source:sourceId}]};}};
 const readImmutable=read??(async d=>({bytes:image,sourceVersion:d.sourceVersion,immutableVersion:'synthetic-fixture-only',sha256:sha(image)}));
 // Explicit synthetic validator. This verifies orchestration, not malware scanning.
 const validateAndPrepare=validate??(async x=>({validated:true,sourceSha256:x.sha256,mime:'image/png',bytes:x.bytes}));
 return {calls,worker:createFreshMediaWorker({db,readImmutable,validateAndPrepare})};
}
test('reads an authorized physical fixture file and stores the exact checked snapshot',async()=>{
 const root=await mkdtemp(join(tmpdir(),'bito-fresh-media-'));
 try{
  await mkdir(join(root,objectId,'fotos'),{recursive:true});
  await writeFile(join(root,descriptor.path),image,{flag:'wx'});
  const s=setup({read:async d=>{
   assert.deepEqual(d,descriptor);
   const bytes=await readFile(join(root,d.path));
   return {bytes,sourceVersion:d.sourceVersion,immutableVersion:'local-exclusive-create-fixture',sha256:sha(bytes)};
  }});
  assert.equal(await s.worker(args),sourceId);
  assert.equal(s.calls.length,2);
  assert.equal(s.calls[1].sql,MEDIA_STORE_SQL);
  assert.deepEqual(JSON.parse(s.calls[1].values[5]),descriptor);
  assert.deepEqual(s.calls[1].values[7],image);
  assert.throws(()=>assertFreshStagingQuery('publication',MEDIA_STORE_SQL,s.calls[1].values));
 }finally{await rm(root,{recursive:true,force:true});}
});
test('refuses cross-object paths, mutable sources, failed validation and wrong digests',async()=>{
 for(const s of [
  setup({source:{...descriptor,path:publicationId+'/fotos/fixture.png'}}),
  setup({source:{...descriptor,path:objectId+'/fotos/../fixture.png'}}),
  setup({read:async d=>({bytes:image,sourceVersion:d.sourceVersion,sha256:sha(image)})}),
  setup({read:async d=>({bytes:image,sourceVersion:'2025-01-01',immutableVersion:'v1',sha256:sha(image)})}),
  setup({read:async d=>({bytes:image,sourceVersion:d.sourceVersion,immutableVersion:'v1',sha256:'0'.repeat(64)})}),
  setup({validate:async x=>({validated:false,sourceSha256:x.sha256,mime:'image/png',bytes:x.bytes})}),
  setup({validate:async x=>({validated:true,sourceSha256:x.sha256,mime:'image/jpeg',bytes:x.bytes})})
 ]){
  await assert.rejects(s.worker(args));
  assert.equal(s.calls.length,1);
 }
 assert.throws(()=>createFreshMediaWorker({db:{query(){}}}));
});
