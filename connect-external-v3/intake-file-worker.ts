// Node-only worker candidate. No route, no production credentials or scheduling.
import {createHash} from 'node:crypto';
import {bindPrivateStorageToTransfer} from './private-storage-adapter.ts';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const exec=promisify(execFile);
const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
type Scan={verdict:'clean'|'blocked'|'error';engine:string};
type Work={data:Uint8Array;digest:string;mime:string;path?:string};
type Query=(statement:string,values:readonly unknown[])=>Promise<readonly Record<string,unknown>[]>;
export const FILE_WORK_SQL={scan:'select * from seller_v3_review.scan_work($1::uuid)',record:'select seller_v3_review.record_scan($1::uuid,$2::text,$3::text,$4::text) as result',transfer:'select * from seller_v3_review.transfer_work($1::uuid)',complete:'select seller_v3_review.complete_intake_transfer($1::uuid,$2::text,$3::text) as result'} as const;
const work=(rows:readonly Record<string,unknown>[]):Work=>{
 if(rows.length!==1)throw Error('No authorized work');const r=rows[0];if(!(r.data instanceof Uint8Array)||r.data.length<12||r.data.length>3*1024*1024||typeof r.digest!=='string'||digest(r.data)!==r.digest||typeof r.mime!=='string'||!['application/pdf','image/jpeg','image/png'].includes(r.mime))throw Error('Invalid work bytes');return {data:r.data,digest:r.digest,mime:r.mime,path:typeof r.path==='string'?r.path:undefined};
};
// ClamAV displays the signature timestamp in the process timezone; force UTC.
export function hasFreshClamAVDefinitions(version:string,now=Date.now()):boolean{
 const m=/^ClamAV [^/\r\n]+\/([1-9]\d*)\/((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) +\d{1,2} \d{2}:\d{2}:\d{2} \d{4})$/.exec(version);
 if(!m||!Number.isFinite(now))return false;
 const stamp=Date.parse(m[2]+' UTC');const age=now-stamp;
 return Number.isFinite(stamp)&&age>=-300000&&age<=48*60*60*1000;
}
/** Requires a separately maintained ClamAV installation and fresh definitions.
 * Scanner errors fail closed. No files sent to third-party scan services.
 * A clean antivirus result is not proof of harmless document content. */
export async function scanWithClamAV(bytes:Uint8Array):Promise<Scan>{
 const dir=await mkdtemp(join(tmpdir(),'bito-intake-'));
 try{
  const path=join(dir,'quarantine.bin');await writeFile(path,bytes,{mode:0o600,flag:'wx'});
  // Never pass database or Storage credentials to the malware scanner subprocess.
  const env={PATH:'/usr/bin:/bin:/usr/local/bin',TZ:'UTC',LC_ALL:'C'};
  const version=(await exec('clamscan',['--version'],{timeout:10000,maxBuffer:16384,env})).stdout.trim();
  if(version.length>200||!hasFreshClamAVDefinitions(version))return {verdict:'error',engine:'ClamAV definitions unavailable or stale'};
  try{const r=await exec('clamscan',['--no-summary','--stdout','--alert-encrypted=yes','--alert-exceeds-max=yes','--',path],{timeout:60000,maxBuffer:65536,env});return {verdict:r.stdout.trim()===path+': OK'?'clean':'error',engine:version}}
  catch(e){return {verdict:(e as {code?:unknown}).code===1?'blocked':'error',engine:version}}
 }catch{return {verdict:'error',engine:'ClamAV unavailable'}}finally{await rm(dir,{recursive:true,force:true})}
}
export async function runFileScan(query:Query,fileId:string,scan:(b:Uint8Array)=>Promise<Scan>=scanWithClamAV){
 const w=work(await query(FILE_WORK_SQL.scan,[fileId]));let result:Scan;try{result=await scan(Uint8Array.from(w.data))}catch{result={verdict:'error',engine:'Scanner error'}}
 if(!['clean','blocked','error'].includes(result.verdict)||typeof result.engine!=='string'||!result.engine.trim()||result.engine.length>200)throw Error('Invalid scanner response');
 const rows=await query(FILE_WORK_SQL.record,[fileId,w.digest,result.verdict,result.engine]);if(rows.length!==1||rows[0].result!==true)throw Error('Scan not recorded');return result.verdict;
}
/** Adapter must target only the existing private bito-objecten bucket.
 * putIfAbsent may return on existing path, but must never overwrite it.
 * A byte-for-byte readback is mandatory before recording the CRM document. */
export type PrivateStorage={putIfAbsent:(path:string,data:Uint8Array,mime:string)=>Promise<void>;read:(path:string)=>Promise<Uint8Array>};
export type TransferStorageLease={storage:PrivateStorage;close:()=>Promise<void>};
export type AcquireTransferStorage=(scope:Readonly<{fileId:string;path:string;digest:string;mime:string;size:number}>)=>Promise<TransferStorageLease>;
// Keep the existing worker interface for isolated callers. Production uses a
// per-job storage lease and never supplies a shared bucket-wide principal.
export async function runFileTransfer(query:Query,storage:PrivateStorage,fileId:string){
 return runScopedFileTransfer(query,async()=>({storage,close:async()=>{}}),fileId);
}
export async function runScopedFileTransfer(query:Query,acquire:AcquireTransferStorage,fileId:string){
 const w=work(await query(FILE_WORK_SQL.transfer,[fileId]));
 if(!w.path||!/^([0-9a-f-]{36})\/documenten\/connect_[0-9a-f-]{36}\.(pdf|jpg|png)$/.test(w.path)||!w.path.includes('/documenten/connect_'+fileId+'.'))throw Error('Invalid destination');
 const scope=Object.freeze({fileId,path:w.path,digest:w.digest,mime:w.mime,size:w.data.byteLength});
 const lease=await acquire(scope);
 try{
  const scoped=bindPrivateStorageToTransfer(lease.storage,scope);
  await scoped.putIfAbsent(w.path,Uint8Array.from(w.data),w.mime);
  const stored=await scoped.read(w.path);if(!(stored instanceof Uint8Array)||stored.length!==w.data.length||digest(stored)!==w.digest)throw Error('Storage digest mismatch');
  const rows=await query(FILE_WORK_SQL.complete,[fileId,w.digest,w.path]);if(rows.length!==1||typeof rows[0].result!=='string')throw Error('CRM registration not confirmed');return rows[0].result;
 }finally{await lease.close();}

}
