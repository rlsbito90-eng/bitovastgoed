import {createHash} from 'node:crypto';
const hex=/^[a-f0-9]{64}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const max=20*1024*1024;
const digest=b=>createHash('sha256').update(b).digest('hex');
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===k.slice().sort().join(',');
/**
 * Server-only reader of a content-addressed snapshot in one private bucket.
 * resolveBinding MUST read independently recorded, trusted snapshot metadata.
 * Neither a browser-supplied digest nor a digest calculated from the current
 * download establishes the original source binding. The adapter verifies
 * bytes against that prior binding, not provider WORM/object-lock semantics.
 * A missing, overwritten or deleted snapshot fails closed.
 */
export function createBoundMediaSnapshotReader({storage,bucket,resolveBinding}){
 if(typeof storage?.from!=='function'||typeof resolveBinding!=='function'||typeof bucket!=='string'||!/^bito-connect-[a-z0-9-]{1,48}$/.test(bucket))throw Error('Missing private snapshot dependencies');
 const store=storage.from(bucket);
 if(typeof store?.download!=='function')throw Error('Missing snapshot download port');
 return async descriptor=>{
  if(!keys(descriptor,['path','kind','bytes','sourceVersion'])||typeof descriptor.path!=='string'||descriptor.path.length>500||descriptor.path.includes('..')||
   !uuid.test(descriptor.path.split('/')[0]??'')||!/^([a-f0-9-]{36})\/(fotos|documenten)\/[A-Za-z0-9_-][A-Za-z0-9._-]*\.(jpg|jpeg|png|webp|pdf)$/i.test(descriptor.path)||
   !['foto','document','plattegrond'].includes(descriptor.kind)||!Number.isSafeInteger(descriptor.bytes)||descriptor.bytes<1||descriptor.bytes>max||typeof descriptor.sourceVersion!=='string'||!Number.isFinite(Date.parse(descriptor.sourceVersion)))throw Error('Invalid snapshot descriptor');
  const binding=await resolveBinding(Object.freeze({...descriptor}));
  if(!keys(binding,['sourcePath','sourceKind','sourceBytes','sourceVersion','sha256','snapshotId'])||
   binding.sourcePath!==descriptor.path||binding.sourceKind!==descriptor.kind||binding.sourceBytes!==descriptor.bytes||binding.sourceVersion!==descriptor.sourceVersion||
   typeof binding.sha256!=='string'||!hex.test(binding.sha256)||typeof binding.snapshotId!=='string'||!uuid.test(binding.snapshotId))throw Error('No matching trusted source binding');
  // Never accept a caller-provided bucket, URL, storage path or signed URL.
  const key='snapshots/'+descriptor.path.split('/')[0]+'/'+binding.snapshotId+'/'+binding.sha256;
  const response=await store.download(key);
  if(response?.error||!(response?.data instanceof Blob)||response.data.size!==binding.sourceBytes||response.data.size>max)throw Error('Bound snapshot unavailable');
  const bytes=Buffer.from(await response.data.arrayBuffer());
  if(bytes.length!==binding.sourceBytes||digest(bytes)!==binding.sha256)throw Error('Bound snapshot digest mismatch');
  return {bytes,sourceVersion:binding.sourceVersion,immutableVersion:binding.snapshotId+':'+binding.sha256,sha256:binding.sha256};
 };
}
