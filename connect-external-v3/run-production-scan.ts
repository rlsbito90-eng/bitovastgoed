// Standalone production scanner: run this once from the dedicated worker
// host's scheduler, never from a web server or GitHub Actions with secrets.
// No access to seller/admin or transfer credentials.
import {createDocumentProductionDb} from '../portal-server/v3-production-seller-db.mjs';
import {runScanBatch} from './document-queue-worker.ts';

const controller=new AbortController();
const stop=()=>controller.abort();
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
let db:ReturnType<typeof createDocumentProductionDb>|undefined;
try{
 if(process.env.BITO_CONNECT_DOCUMENT_WORKER_TRANSFER_PASSWORD!==undefined)throw Error('Transfer credential forbidden on scan host');
 db=createDocumentProductionDb('scan',process.env);
 const report=await runScanBatch(db,controller.signal);
 console.log(JSON.stringify({component:'bito-connect-scan',...report}));
 if(report.failed||report.scanErrors)process.exitCode=1;
}catch{
 console.error(JSON.stringify({component:'bito-connect-scan',status:'unavailable'}));
 process.exitCode=1;
}finally{
 if(db)await db.close().catch(()=>{process.exitCode=1;});
 process.removeListener('SIGINT',stop);
 process.removeListener('SIGTERM',stop);
}
