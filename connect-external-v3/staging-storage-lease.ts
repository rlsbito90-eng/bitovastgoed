// Closed staging candidate: join the exact-job SQL functions and verified Storage SDK.
import {createV3StagingStorage} from './staging-storage-transport';
import type {AcquireTransferStorage,PrivateStorage} from './intake-file-worker';
import type {TransferStorageScope} from './private-storage-adapter';
const REF='omdxaxicsolspjzbsjfb';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const STAGING_LEASE_SQL=Object.freeze({
 issue:'select seller_v3_review.issue_storage_worker_job($1::uuid,$2::uuid) as allowed',
 revoke:'select seller_v3_review.revoke_storage_worker_job($1::uuid,$2::uuid) as allowed'
});
type Identity=Readonly<{subject:string;sessionId:string;token:string}>;
type Scope=Readonly<TransferStorageScope&{fileId:string}>;
type Db={query:(sql:string,args:readonly unknown[])=>Promise<{rows:readonly unknown[]}>};
type Config={projectRef:string;publishableKey:string;db:Db;identity:()=>Promise<Identity>};
function allowed(r:{rows:readonly unknown[]}){
 return Array.isArray(r?.rows)&&r.rows.length===1&&!!r.rows[0]&&typeof r.rows[0]==='object'&&Object.keys(r.rows[0]).length===1&&(r.rows[0] as {allowed?:unknown}).allowed===true;
}
const denied=():never=>{throw Error('Document storage lease unavailable');};
export function makeStagingStorageLease(config:Config,makeStorage:typeof createV3StagingStorage=createV3StagingStorage):AcquireTransferStorage{
 if(typeof window!=='undefined'||config.projectRef!==REF||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey)||typeof config.db?.query!=='function'||typeof config.identity!=='function')denied();
 const {db,identity,publishableKey}=config;
 let busy=false;
 return async(input:Scope)=>{
  if(busy||!UUID.test(input.fileId)||!input.path.includes('/documenten/connect_'+input.fileId+'.'))denied();
  busy=true;
  const scope=Object.freeze({...input});
  let id:Identity|undefined;
  let issued=false;
  const command=async(sql:string)=>allowed(await db.query(sql,[scope.fileId,id!.sessionId]));
  try{
   id=Object.freeze({...await identity()});
   if(!UUID.test(id.subject)||!UUID.test(id.sessionId))denied();
   // Verify the identity and construct the exact-path adapter before requesting a lease.
   const storage=await makeStorage({projectRef:REF,publishableKey,...id,scope});
   if(!await command(STAGING_LEASE_SQL.issue))denied();
   issued=true;
   let closed=false;
   let closing:Promise<void>|undefined;
   const check=()=>{if(closed)denied();};
   const guarded:PrivateStorage=Object.freeze({
    async putIfAbsent(path,bytes,mime){check();await storage.putIfAbsent(path,bytes,mime);},
    async read(path){check();return storage.read(path);}
   });
   return Object.freeze({storage:guarded,close(){
    if(closing)return closing;
    closed=true;
    closing=(async()=>{
     try{if(!await command(STAGING_LEASE_SQL.revoke))denied();}
     finally{busy=false;}
    })();
    return closing;
   }});
  }catch{
   // If a confirmed grant was acquired, attempt cleanup. An ambiguous issue
   // response is not a usable grant; the server's five-minute expiry is a backstop.
   if(issued&&id){try{await command(STAGING_LEASE_SQL.revoke);}catch{}}
   busy=false;
   return denied();
  }
 };
}
