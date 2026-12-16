// Standalone transfer command for the dedicated private worker host.
// Open a provider session only when the first authorized file needs storage.
import {loadWorkerCredential} from './worker-credential.ts';
import {createDocumentProductionDb} from '../portal-server/v3-production-seller-db.mjs';
import {runTransferBatch} from './document-queue-worker.ts';
import {bindStorageLeaseProvider,openProductionStorageSession} from './production-storage-lease.ts';
import type {AcquireTransferStorage} from './intake-file-worker.ts';

const controller=new AbortController();
const stop=()=>controller.abort();
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
let db:ReturnType<typeof createDocumentProductionDb>|undefined;
let session:Awaited<ReturnType<typeof openProductionStorageSession>>|undefined;
let acquire:AcquireTransferStorage|undefined;
try{
 const env=loadWorkerCredential('transfer');
 const port=createDocumentProductionDb('transfer',env);
 db=port;
 const report=await runTransferBatch(port,async scope=>{
  if(controller.signal.aborted)throw Error('Worker stopped');
  if(!acquire){
   session=await openProductionStorageSession(env);
   acquire=bindStorageLeaseProvider(port,session,env.BITO_CONNECT_DOCUMENT_WORKER_STORAGE_SUBJECT??'');
  }
  return acquire(scope);
 },controller.signal);
 console.log(JSON.stringify({component:'bito-connect-transfer',...report}));
 if(report.failed)process.exitCode=1;
}catch{
 console.error(JSON.stringify({component:'bito-connect-transfer',status:'unavailable'}));
 process.exitCode=1;
}finally{
 if(session)await session.close().catch(()=>{process.exitCode=1;});
 if(db)await db.close().catch(()=>{process.exitCode=1;});
 process.removeListener('SIGINT',stop);
 process.removeListener('SIGTERM',stop);
}
