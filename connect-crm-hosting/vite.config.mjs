import {defineConfig} from 'vite';
import {dirname,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeFullCrmConfig} from './full-crm-config.mjs';
import {readCrmAcceptanceScope,readHostedCrmBrowserConfig} from '../portal-server/hosted-preview.mjs';
import {freshStagingPortInventory} from '../portal-server/fresh-staging-db.mjs';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..');
export default defineConfig(()=>{
 const config=readHostedCrmBrowserConfig(process.env,freshStagingPortInventory());
 if(process.env.BITO_CONNECT_CRM_FULL_APP_ENABLED==='true'){
  const scope=readCrmAcceptanceScope(process.env);
  if(!config||scope?.readonly!==true)throw Error('Full CRM build requires closed synthetic read scope');
  return makeFullCrmConfig({...config,subject:scope.subject,origin:'https://'+process.env.VERCEL_URL});
 }
 return {root:here,publicDir:false,envDir:here,envPrefix:'BITO_CONNECT_CRM_NO_AUTO_EXPOSURE_',
  define:{__BITO_CONNECT_CRM_TEST_CONFIG__:JSON.stringify(config)},
  plugins:[{name:'crm-rehearsal-boundary',generateBundle(_,bundle){
   for(const chunk of Object.values(bundle)){if(chunk.type!=='chunk')continue;
    for(const id of Object.keys(chunk.modules)){const p=relative(root,id.replace(/^\0/,'').split('?')[0]).replaceAll('\\','/');
     if(p.startsWith('portal-server/')||p.startsWith('src/integrations/')||p.startsWith('src/hooks/')||p.startsWith('src/lib/portal/server/')||p.startsWith('src/components/'))this.error('Forbidden CRM rehearsal browser module');
    }
   }
  }}],
  build:{outDir:resolve(here,'dist'),emptyOutDir:true,sourcemap:false}};
});
