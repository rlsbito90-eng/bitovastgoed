import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {assertHostedCrmPreviewIdentity} from '../portal-server/hosted-preview.mjs';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..');
assertHostedCrmPreviewIdentity(process.env);
for(const [command,args] of [[process.execPath,[resolve(here,'bundle-server.mjs')]],['npm',['exec','--','vite','build','--config',resolve(here,'vite.config.mjs')]]]){
 const result=spawnSync(command,args,{cwd:root,env:process.env,stdio:'inherit'});
 if(result.status!==0)process.exit(result.status??1);
}
