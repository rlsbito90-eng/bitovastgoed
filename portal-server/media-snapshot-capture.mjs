import {createHash,randomUUID} from 'node:crypto';
import {createBoundMediaSnapshotReader} from './bound-media-snapshot.mjs';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const hex=/^[a-f0-9]{64}$/;
const max=20*1024*1024;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===k.slice().sort().join(',');
const equalDescriptor=(a,b)=>a&&b&&['path','kind','bytes','sourceVersion'].every(k=>a[k]===b[k]);
const equalBinding=(a,b)=>a&&b&&['sourcePath','sourceKind','sourceBytes','sourceVersion','sha256','snapshotId'].every(k=>a[k]===b[k]);
/**
 * Isolated candidate: capture a source version ONLY when a trusted ingestion
 * record already contains its digest. Never backfill the expected hash from
 * a mutable Storage download or from a browser supplied descriptor.
 *
 * resolveIntake must read an independently committed intake record and check
 * current source permissions. register must be an atomic insert-or-return
 * keyed by object/source identity/version, rechecking that intake record.
 * The registry may return another concurrently committed snapshot for the
 * identical intake. Orphans are inaccessible and require explicit GC.
 * No deletes, overwrites, automatic public URL or production wiring.
 */
export function createMediaSnapshotCapture({storage,bucket,resolveIntake,readOriginal,register}){
 if(typeof storage?.from!=='function'||!/^bito-connect-[a-z0-9-]{1,48}$/.test(bucket??'')||![resolveIntake,readOriginal,register].every(x=>typeof x==='function'))throw Error('Missing capture dependencies');
 const store=storage.from(bucket);
 if(typeof store?.upload!=='function'||typeof store?.download!=='function')throw Error('Missing private storage port');
 return async({objectId,source,sourceId,sourceVersion})=>{
  if(![objectId,sourceId].every(x=>typeof x==='string'&&uuid.test(x))||!['foto','document'].includes(source)||typeof sourceVersion!=='string'||!Number.isFinite(Date.parse(sourceVersion)))throw Error('Invalid capture identity');
  const identity=Object.freeze({objectId,source,sourceId,sourceVersion});
  const intake=await resolveIntake(identity);
  if(!keys(intake,['intakeId','objectId','source','sourceId','descriptor','sha256'])||typeof intake.intakeId!=='string'||!uuid.test(intake.intakeId)||intake.objectId!==objectId||intake.source!==source||intake.sourceId!==sourceId||typeof intake.sha256!=='string'||!hex.test(intake.sha256))throw Error('No trusted intake record');
  // Pin independently committed identity and digest before any async storage read.
  const intakeId=intake.intakeId,expectedHash=intake.sha256;
  const d=Object.freeze({...intake.descriptor});
  const dir=source==='foto'?'fotos':'documenten',suffix=source==='foto'?'(?:jpg|jpeg|png|webp)':'(?:[pP][dD][fF])';
  if(!keys(d,['path','kind','bytes','sourceVersion'])||d.sourceVersion!==sourceVersion||typeof d.path!=='string'||d.path.length>500||d.path.includes('..')||!new RegExp('^'+objectId+'/'+dir+'/[a-zA-Z0-9_-][a-zA-Z0-9._-]*[.]'+suffix+'$').test(d.path)||!Number.isSafeInteger(d.bytes)||d.bytes<1||d.bytes>max||!(source==='foto'?['foto','plattegrond']:['document','plattegrond']).includes(d.kind))throw Error('Intake descriptor rejected');
  const raw=await readOriginal(d);
  if(!(raw instanceof Uint8Array)||raw.length!==d.bytes||hash(raw)!==expectedHash)throw Error('Original no longer matches trusted intake');
  const binding=Object.freeze({sourcePath:d.path,sourceKind:d.kind,sourceBytes:d.bytes,sourceVersion:d.sourceVersion,sha256:expectedHash,snapshotId:randomUUID()});
  const path='snapshots/'+objectId+'/'+binding.snapshotId+'/'+binding.sha256;
  const response=await store.upload(path,Buffer.from(raw),{contentType:'application/octet-stream',upsert:false});
  if(response?.error||response?.data?.path!==path)throw Error('Snapshot upload not confirmed');
  const verify=b=>createBoundMediaSnapshotReader({storage,bucket,resolveBinding:async()=>b})(d);
  await verify(binding);
  // A changed source or withdrawn approval between upload and commit is
  // rejected by the atomic registry contract; no usable reference is returned.
  const committed=await register(Object.freeze({...identity,intakeId,binding}));
  if(!keys(committed,['intakeId','objectId','source','sourceId','binding'])||committed.intakeId!==intakeId||committed.objectId!==objectId||committed.source!==source||committed.sourceId!==sourceId||!keys(committed.binding,['sourcePath','sourceKind','sourceBytes','sourceVersion','sha256','snapshotId'])||typeof committed.binding.snapshotId!=='string'||!uuid.test(committed.binding.snapshotId)||!equalDescriptor(d,{path:committed.binding?.sourcePath,kind:committed.binding?.sourceKind,bytes:committed.binding?.sourceBytes,sourceVersion:committed.binding?.sourceVersion})||committed.binding?.sha256!==expectedHash)throw Error('Registry commit not confirmed');
  if(!equalBinding(committed.binding,binding))await verify(committed.binding);
  return Object.freeze({...committed.binding});
 };
}
