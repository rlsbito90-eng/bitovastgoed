// One container per lane. Secrets are supplied only at runtime, never to the
// scanner, signature updater or build. No HTTP listener and no overlapping jobs.
import {spawn, type ChildProcess} from 'node:child_process';
import {mkdtemp,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {validateWorkerCredential} from '../worker-credential.ts';
declare const __BITO_DOCUMENT_WORKER_COMMIT__:string;
const lane=process.argv[2];
const configKey='BITO_RAILWAY_WORKER_CONFIG';
const controller=new AbortController();
const cleanEnv={PATH:'/usr/bin:/bin:/usr/local/bin',TZ:'UTC',LC_ALL:'C',HOME:'/home/node'};
let active:ChildProcess|undefined;
let dir:string|undefined;
function stop(){controller.abort();active?.kill('SIGTERM');}
process.once('SIGTERM',stop);process.once('SIGINT',stop);
async function run(command:string,args:string[],env:Record<string,string>,timeoutMs:number,visible=false){
 if(controller.signal.aborted)return false;
 return new Promise<boolean>(resolve=>{
  const child=spawn(command,args,{env,stdio:visible?['ignore','inherit','inherit']:'ignore',shell:false});
  active=child;
  const timer=setTimeout(()=>child.kill('SIGTERM'),timeoutMs);
  const hard=setTimeout(()=>child.kill('SIGKILL'),timeoutMs+15000);
  child.once('error',()=>{clearTimeout(timer);clearTimeout(hard);active=undefined;resolve(false);});
  child.once('close',code=>{clearTimeout(timer);clearTimeout(hard);active=undefined;resolve(code===0);});
 });
}
try{
 if(lane!=='scan'&&lane!=='transfer')throw Error('lane');
 const mode=process.env.BITO_RAILWAY_WORKER_MODE;
 const raw=process.env[configKey];delete process.env[configKey];
 const revision=(await readFile('/opt/bito-worker/REVISION','utf8')).trim();
 if(revision!==__BITO_DOCUMENT_WORKER_COMMIT__)throw Error('revision');
 if(mode==='sealed'){
  if(raw!==undefined||Object.keys(process.env).some(k=>k.startsWith('BITO_CONNECT_DOCUMENT_WORKER_')||k.startsWith('BITO_CONNECT_PRODUCTION_')||k.startsWith('BITO_CONNECT_INTERNAL_')))throw Error('sealed-config');
  // No credentials, network requests, signatures or application SQL.
  if(lane==='scan'&&!await run('/usr/bin/clamscan',['--version'],cleanEnv,10000))throw Error('scanner binary unavailable');
  console.log(JSON.stringify({component:'bito-connect-'+lane,status:'sealed-installation-verified',revision}));
  process.exit(0);
 }
 if(mode!=='active')throw Error('mode');
 if(!raw||Buffer.byteLength(raw)>98304||Object.keys(process.env).some(k=>k.startsWith('BITO_CONNECT_DOCUMENT_WORKER_')||k.startsWith('BITO_CONNECT_PRODUCTION_')||k.startsWith('BITO_CONNECT_INTERNAL_')))throw Error('config');
 const credential=JSON.parse(raw);
 validateWorkerCredential(lane,credential,__BITO_DOCUMENT_WORKER_COMMIT__);
 dir=await mkdtemp(join(tmpdir(),'bito-worker-'));
 await writeFile(join(dir,'worker-config'),JSON.stringify(credential),{mode:0o600,flag:'wx'});
 let lastRefresh=0;
 while(!controller.signal.aborted){
  let ready=true;
  if(lane==='scan'&&Date.now()-lastRefresh>=6*60*60*1000){
   ready=await run('/usr/bin/freshclam',['--config-file=/etc/bito-freshclam.conf','--stdout'],cleanEnv,180000);
   if(ready)lastRefresh=Date.now();
   else if(!controller.signal.aborted)console.error(JSON.stringify({component:'bito-connect-scan',status:'signature-refresh-unavailable'}));
  }
  if(ready&&!controller.signal.aborted){
   const ok=await run(process.execPath,['/opt/bito-worker/'+lane+'.mjs'],{...cleanEnv,CREDENTIALS_DIRECTORY:dir},15*60*1000,true);
   if(!ok&&!controller.signal.aborted)console.error(JSON.stringify({component:'bito-connect-'+lane,status:'batch-unavailable'}));
  }
  if(!controller.signal.aborted)await delay(ready?120000:3600000,undefined,{signal:controller.signal});
 }
}catch{
 if(!controller.signal.aborted){console.error(JSON.stringify({component:'bito-connect-worker',status:'startup-unavailable'}));process.exitCode=1;}
}finally{
 if(dir)await rm(dir,{recursive:true,force:true}).catch(()=>{process.exitCode=1;});
 process.removeListener('SIGTERM',stop);process.removeListener('SIGINT',stop);
}
