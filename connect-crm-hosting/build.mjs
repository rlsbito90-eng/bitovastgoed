import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {assertHostedCrmPreviewIdentity,readHostedCrmEnv,readCrmAcceptanceScope} from '../portal-server/hosted-preview.mjs';
import {freshStagingPortInventory,createFreshStagingDb} from '../portal-server/fresh-staging-db.mjs';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..');
assertHostedCrmPreviewIdentity(process.env);
// No credentials or role logins are required for ordinary closed CI builds.
if(process.env.BITO_CONNECT_CRM_BROWSER_ENABLED==='true'){
 const scope=readCrmAcceptanceScope(process.env);
 if(!scope)throw Error('Missing bounded owner acceptance scope');
 const {configs}=readHostedCrmEnv(process.env,freshStagingPortInventory());
 for(const kind of ['account','budget','publication']){
  const db=createFreshStagingDb(kind,configs[kind]);
  try{await db.probeConnection();console.log('PASS: owner acceptance connection '+kind);}
  catch{throw Error('Owner acceptance database connection failed: '+kind);}
  finally{await db.close();}
 }
}
for(const [command,args] of [[process.execPath,[resolve(here,'bundle-server.mjs')]],['npm',['exec','--','vite','build','--config',resolve(here,'vite.config.mjs')]]]){
 const result=spawnSync(command,args,{cwd:root,env:process.env,stdio:'inherit'});
 if(result.status!==0)process.exit(result.status??1);
}
