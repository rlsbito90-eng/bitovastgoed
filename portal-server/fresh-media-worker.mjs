import {createHash} from 'node:crypto';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const max=20*1024*1024;
export const MEDIA_SOURCE_SQL='select bito_portal_private.runtime_media_source($1::uuid,$2::uuid,$3::integer,$4::text,$5::uuid) as result';
export const MEDIA_STORE_SQL='select bito_portal_private.runtime_store_prepared_media($1::uuid,$2::uuid,$3::integer,$4::text,$5::uuid,$6::text::jsonb,$7::text,$8::bytea) as result';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function one(rows){if(!Array.isArray(rows)||rows.length!==1||!Object.hasOwn(rows[0]??{},'result'))throw Error('Invalid media port result');return rows[0].result;}
function allowedMime(source,mime,bytes){
 if(source==='document')return mime==='application/pdf'&&bytes.subarray(0,5).toString('ascii')==='%PDF-';
 if(mime==='image/png')return bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
 if(mime==='image/jpeg')return bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex'));
 if(mime==='image/webp')return bytes.subarray(0,4).toString('ascii')==='RIFF'&&bytes.subarray(8,12).toString('ascii')==='WEBP';
 return false;
}
/** Trusted server worker. Browser never supplies a storage key, bytes, provider
 * identity or an attestation. readImmutable must resolve an immutable
 * provider version and verify its binding to the CRM source snapshot.
 * validateAndPrepare must fully inspect and sanitize/approve the artifact.
 * Neither a MIME prefix nor this orchestration is a full content scanner.
 */
export function createFreshMediaWorker({db,readImmutable,validateAndPrepare}){
 if(typeof db?.query!=='function'||typeof readImmutable!=='function'||typeof validateAndPrepare!=='function')throw Error('Missing media worker dependencies');
 return async({actor,objectId,publicationId,revision,source,sourceId})=>{
  if(![actor,objectId,publicationId,sourceId].every(v=>typeof v==='string'&&uuid.test(v))||!Number.isSafeInteger(revision)||revision<0||revision>2147483647||!['foto','document'].includes(source))throw Error('Invalid media request');
  const args=[actor,publicationId,revision,source,sourceId];
  const descriptor=one((await db.query(MEDIA_SOURCE_SQL,args)).rows);
  if(!descriptor||typeof descriptor!=='object'||Array.isArray(descriptor)||Object.keys(descriptor).sort().join(',')!=='bytes,kind,path,sourceVersion')throw Error('Media source unavailable');
  const {path,kind,bytes,sourceVersion}=descriptor;
  const dir=source==='foto'?'fotos':'documenten';
  const suffix=source==='foto'?'(?:jpg|jpeg|png|webp)':'(?:[pP][dD][fF])';
  const pattern=new RegExp('^'+objectId+'/'+dir+'/[a-zA-Z0-9_-][a-zA-Z0-9._-]*[.]'+suffix+'$');
  if(typeof path!=='string'||path.length>500||path.includes('..')||!pattern.test(path)||!Number.isSafeInteger(bytes)||bytes<1||bytes>max||typeof sourceVersion!=='string'||!Number.isFinite(Date.parse(sourceVersion))||!(source==='foto'?['foto','plattegrond']:['document','plattegrond']).includes(kind))throw Error('Invalid media descriptor');
  // Pass only the authorized source descriptor to a server-owned storage adapter.
  const snapshot=Object.freeze({...descriptor});
  const input=await readImmutable(snapshot);
  if(!input||typeof input.immutableVersion!=='string'||!input.immutableVersion||input.sourceVersion!==sourceVersion||!(input.bytes instanceof Uint8Array)||input.bytes.byteLength!==bytes||typeof input.sha256!=='string')throw Error('Unverified media source');
  const raw=Buffer.from(input.bytes);
  const inputHash=digest(raw);
  if(input.sha256!==inputHash)throw Error('Media source digest mismatch');
  const output=await validateAndPrepare(Object.freeze({source,kind,bytes:Buffer.from(raw),sha256:inputHash}));
  if(!output||output.validated!==true||output.sourceSha256!==inputHash||!(output.bytes instanceof Uint8Array)||output.bytes.byteLength<8||output.bytes.byteLength>max)throw Error('Media validation failed');
  const prepared=Buffer.from(output.bytes);
  if(!allowedMime(source,output.mime,prepared))throw Error('Prepared media signature mismatch');
  // SQL rechecks current revision and descriptor in the same transaction as store.
  const result=one((await db.query(MEDIA_STORE_SQL,[...args,JSON.stringify(snapshot),output.mime,prepared])).rows);
  if(typeof result!=='string'||!uuid.test(result))throw Error('Invalid prepared media id');
  return result;
 };
}
