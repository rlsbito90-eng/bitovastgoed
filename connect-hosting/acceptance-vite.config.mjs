import {defineConfig} from 'vite';
import {dirname,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readHostedExternalBrowserConfig} from '../portal-server/hosted-preview.mjs';
import {freshStagingPortInventory} from '../portal-server/fresh-staging-db.mjs';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..');
export default defineConfig(()=>{
 const config=readHostedExternalBrowserConfig(process.env,freshStagingPortInventory());
 if(!config)throw Error('External acceptance console is closed');
 return {root:resolve(here,'acceptance'),publicDir:false,envDir:here,envPrefix:'BITO_CONNECT_EXTERNAL_NO_AUTO_EXPOSURE_',define:{__BITO_EXTERNAL_TEST_CONFIG__:JSON.stringify(config)},plugins:[{name:'external-acceptance-boundary',generateBundle(_,bundle){
 for(const chunk of Object.values(bundle)){if(chunk.type!=='chunk')continue;for(const id of Object.keys(chunk.modules)){const p=relative(root,id.replace(/^\0/,'').split('?')[0]).replaceAll('\\','/');if(p.startsWith('src/')||p.startsWith('portal-server/'))this.error('Forbidden internal module');}}
 }}],build:{outDir:resolve(here,'dist'),emptyOutDir:true,sourcemap:false}};
});