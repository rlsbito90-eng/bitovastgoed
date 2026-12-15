// Bounded background worker. No browser, admin, seller or generic DB access.
// A single scheduler instance per lane is required. The database rechecks
// authorization at every work/finalization command; a listed ID is not a grant.
import {runFileScan,runScopedFileTransfer,scanWithClamAV,type AcquireTransferStorage} from './intake-file-worker.ts';
export const QUEUE_SQL=Object.freeze({
 scan:'select file_id from seller_v3_review.pending_scan_jobs()',
 transfer:'select file_id from seller_v3_review.pending_transfer_jobs()'
});
type Lane=keyof typeof QUEUE_SQL;
export type DocumentDb={query:(sql:string,values:readonly unknown[])=>Promise<{rows:readonly unknown[]}>;close:()=>Promise<void>};
type Scanner=typeof scanWithClamAV;
type Batch={selected:number;processed:number;clean:number;blocked:number;scanErrors:number;failed:number;stopped:boolean};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
async function query(db:DocumentDb,sql:string,values:readonly unknown[]){
 const response=await db.query(sql,values);
 if(!response||!Array.isArray(response.rows)||response.rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw Error('Invalid document worker response');
 return response.rows as readonly Record<string,unknown>[];
}
async function pending(db:DocumentDb,lane:Lane){
 const rows=await query(db,QUEUE_SQL[lane],[]);
 if(rows.length>10||rows.some(r=>Object.keys(r).length!==1||typeof r.file_id!=='string'||!uuid.test(r.file_id)))throw Error('Invalid document queue');
 const ids=rows.map(r=>r.file_id as string);
 if(new Set(ids).size!==ids.length)throw Error('Duplicate document queue items');
 return ids;
}
async function processBatch(db:DocumentDb,lane:Lane,process:(fileId:string)=>Promise<'clean'|'blocked'|'error'|'transferred'>,signal?:AbortSignal):Promise<Batch>{
 const report:Batch={selected:0,processed:0,clean:0,blocked:0,scanErrors:0,failed:0,stopped:false};
 if(signal?.aborted)return {...report,stopped:true};
 const ids=await pending(db,lane);report.selected=ids.length;
 for(const id of ids){
  if(signal?.aborted){report.stopped=true;break;}
  try{
   const result=await process(id);
   report.processed++;
   if(result==='clean')report.clean++;
   if(result==='blocked')report.blocked++;
   if(result==='error')report.scanErrors++;
  }catch{report.failed++;}
 }
 // Never include file IDs, paths, credentials, contents or raw exceptions.
 return Object.freeze(report);
}
export function runScanBatch(db:DocumentDb,signal?:AbortSignal,scanner:Scanner=scanWithClamAV){
 return processBatch(db,'scan',id=>runFileScan((sql,values)=>query(db,sql,values),id,scanner),signal);
}
export function runTransferBatch(db:DocumentDb,acquire:AcquireTransferStorage,signal?:AbortSignal){
 if(typeof acquire!=='function')throw Error('Missing scoped storage lease provider');
 return processBatch(db,'transfer',async id=>{
  await runScopedFileTransfer((sql,values)=>query(db,sql,values),acquire,id);
  return 'transferred';
 },signal);
}
// The caller must schedule one non-overlapping instance. No network listener,
// silent restart, production credentials or overlapping intervals.
export function makeDocumentCycle(work:()=>Promise<Batch>){
 let running=false;
 return async()=>{
  if(running)throw Error('Document cycle already in progress');
  running=true;
  try{return await work();}finally{running=false;}
 };
}
