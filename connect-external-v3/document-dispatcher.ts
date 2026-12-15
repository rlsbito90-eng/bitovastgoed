// Dedicated Node worker, independent from Vercel HTTP request lifetime.
// The injected database ports must be authenticated as the exact scan/transfer
// roles. The storage factory must obtain a per-job scoped Storage session;
// there is deliberately no service-role fallback or browser-supplied job ID.
import {runFileScan,runFileTransfer,type PrivateStorage} from './intake-file-worker.ts';
export const DOCUMENT_QUEUE_SQL=Object.freeze({
 scan:'select file_id from seller_v3_review.pending_scan_jobs()',
 transfer:'select file_id from seller_v3_review.pending_transfer_jobs()'
});
type Query=(statement:string,values:readonly unknown[])=>Promise<readonly Record<string,unknown>[]>;
type Ports={scan:Query;transfer:Query;storageFor:(fileId:string)=>Promise<PrivateStorage>;signal?:AbortSignal};
type Counts={scanned:number;blocked:number;scanFailed:number;transferred:number;transferDeferred:number};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function jobIds(rows:readonly Record<string,unknown>[]):string[]{
 if(!Array.isArray(rows)||rows.length>10||rows.some(r=>!r||Object.keys(r).length!==1||typeof r.file_id!=='string'||!uuid.test(r.file_id)))throw Error('Invalid document queue response');
 const ids=rows.map(r=>r.file_id as string);
 if(new Set(ids).size!==ids.length)throw Error('Duplicate document job');
 return ids;
}
/** Sequential bounded processing. Database functions recheck permissions and
 * digest at every step. Failed transfer is not marked complete. A subsequent
 * cycle can retry the same immutable destination without overwriting bytes. */
export function createDocumentDispatcher(ports:Ports){
 if(typeof window!=='undefined'||typeof ports.scan!=='function'||typeof ports.transfer!=='function'||ports.scan===ports.transfer||typeof ports.storageFor!=='function')throw Error('Invalid document worker ports');
 let running=false;
 return async function cycle():Promise<Counts>{
  if(running)throw Error('Document cycle already in progress');
  running=true;
  const counts:Counts={scanned:0,blocked:0,scanFailed:0,transferred:0,transferDeferred:0};
  try{
   if(ports.signal?.aborted)return counts;
   const scans=jobIds(await ports.scan(DOCUMENT_QUEUE_SQL.scan,[]));
   for(const id of scans){
    if(ports.signal?.aborted)return counts;
    try{const verdict=await runFileScan(ports.scan,id);if(verdict==='clean')counts.scanned++;else if(verdict==='blocked')counts.blocked++;else counts.scanFailed++;}
    catch{counts.scanFailed++;}
   }
   if(ports.signal?.aborted)return counts;
   const transfers=jobIds(await ports.transfer(DOCUMENT_QUEUE_SQL.transfer,[]));
   for(const id of transfers){
    if(ports.signal?.aborted)return counts;
    try{const storage=await ports.storageFor(id);await runFileTransfer(ports.transfer,storage,id);counts.transferred++;}
    catch{counts.transferDeferred++;}
   }
   return counts;
  }finally{running=false;}
 };
}
