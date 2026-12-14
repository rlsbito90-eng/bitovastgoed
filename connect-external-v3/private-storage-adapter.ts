// Candidate adapter only; no client creation, credentials, route or runtime activation.
// The supplied transport MUST be authenticated as a narrowly scoped storage principal.
// Supabase RLS and project isolation require separate operational validation.
import {createHash} from 'node:crypto';
import type {PrivateStorage} from './intake-file-worker';

const MAX_BYTES=3*1024*1024;
const BUCKET='bito-objecten';
const UUID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const PATH=new RegExp('^'+UUID+'/documenten/connect_'+UUID+'\\.(pdf|jpg|png)$');
const MIME:Record<string,string>={pdf:'application/pdf',jpg:'image/jpeg',png:'image/png'};
type Failure={statusCode?:string|number;code?:string};
type Bucket={
 upload:(path:string,body:Uint8Array,options:{upsert:false;contentType:string;cacheControl:string})=>Promise<{error:Failure|null}>;
 download:(path:string)=>Promise<{data:Blob|null;error:Failure|null}>;
};
type StorageTransport={from:(bucket:string)=>Bucket};
function extension(path:string){
 const match=PATH.exec(path);
 if(!match||match[0]!==path)throw Error('Storage destination rejected');
 return match[1];
}
function digest(bytes:Uint8Array){return createHash('sha256').update(bytes).digest('hex')}
function checkSize(bytes:Uint8Array){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<12||bytes.byteLength>MAX_BYTES)throw Error('Storage payload rejected');
}
export function createPrivateStorageAdapter(storage:StorageTransport):PrivateStorage{
 const bucket=storage.from(BUCKET);
 const read=async(path:string)=>{
  extension(path);
  const {data,error}=await bucket.download(path);
  if(error||!data||data.size<12||data.size>MAX_BYTES)throw Error('Private storage read failed');
  const bytes=new Uint8Array(await data.arrayBuffer());checkSize(bytes);
  return bytes;
 };
 return {
  read,
  async putIfAbsent(path,bytes,mime){
   const ext=extension(path);checkSize(bytes);
   if(MIME[ext]!==mime)throw Error('Storage MIME rejected');
   const copy=Uint8Array.from(bytes);
   const {error}=await bucket.upload(path,copy,{upsert:false,contentType:mime,cacheControl:'0'});
   if(!error)return;
   // Only an explicit duplicate is eligible for retry; no overwrite or deletion.
   if(String(error.statusCode)!=='409'&&error.code!=='ResourceAlreadyExists')throw Error('Private storage upload failed');
   const existing=await read(path);
   if(existing.length!==copy.length||digest(existing)!==digest(copy))throw Error('Private storage conflict');
  }
 };
}
