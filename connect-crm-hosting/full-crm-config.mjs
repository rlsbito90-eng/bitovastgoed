import {resolve,dirname,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import react from '@vitejs/plugin-react';
import {closedCrmFixture} from '../portal-server/closed-crm-read-acceptance.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repository=resolve(here,'..');
const original=resolve(repository,'src/integrations/supabase/client'),adapter=resolve(here,'full-crm/client.ts');
export function makeFullCrmConfig(config,{outDir=resolve(here,'dist')}={}){
 const f=closedCrmFixture;
 if(!config||config.url!=='https://omdxaxicsolspjzbsjfb.supabase.co'||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey??'')||!/^https:\/\/bito-connect-crm-preview-[a-z0-9-]+-bitovastgoed\.vercel\.app$/.test(config.origin??'')||config.subject!==f.subject)throw Error('Invalid full CRM public fixture configuration');
 const browser={url:config.url,publishableKey:config.publishableKey,origin:config.origin,subject:f.subject,objectId:f.objectId,relationId:f.relationId,sellerId:'b1700000-0000-4000-8000-000000000020'};
 return {
  root:resolve(here,'full-crm'),envDir:resolve(here,'full-crm'),envPrefix:'BITO_CONNECT_FULL_CRM_NEVER_AUTO_EXPOSE_',publicDir:false,
  resolve:{alias:[{find:'@/integrations/supabase/client',replacement:adapter},{find:'@',replacement:resolve(repository,'src')}]},
  define:{__BITO_FULL_CRM_CONFIG__:JSON.stringify(browser),...Object.fromEntries(['ACCOUNT_ADMIN','VERSIONED_TERMS','TEMPLATES','PUBLICATIE'].map(k=>['import.meta.env.VITE_CONNECT_'+k+'_ENABLED',JSON.stringify('true')])),
   'import.meta.env.VITE_AUTH_UI_ENABLED':JSON.stringify('true'),'import.meta.env.VITE_NOLOGIN_PREVIEW':JSON.stringify('false')},
  plugins:[{name:'full-crm-isolated-provider',enforce:'pre',resolveId(source,importer){
   if(importer&&source.startsWith('.')&&resolve(dirname(importer.split('?')[0]),source).replace(/\.[tj]sx?$/,'')===original)return adapter;
   return null;
  },async generateBundle(_,bundle){
   let found=false;
   for(const chunk of Object.values(bundle)){
    if(chunk.type!=='chunk')continue;
    for(const id of Object.keys(chunk.modules)){
     const p=relative(repository,id.replace(/^\0/,'').split('?')[0]).replaceAll('\\','/');
     if(p==='connect-crm-hosting/full-crm/client.ts')found=true;
     if(p.startsWith('portal-server/')||p.startsWith('src/lib/portal/server/')||p==='src/integrations/supabase/client.ts')this.error('Forbidden module in isolated CRM browser bundle: '+p);
    }
   }
   if(!found)this.error('Isolated CRM provider missing from browser bundle');
   for(const fileName of ['logo-bito-vastgoed.png','apple-touch-icon-v3.png'])this.emitFile({type:'asset',fileName,source:await readFile(resolve(repository,'public',fileName))});
  }},react()],
  css:{postcss:repository},build:{outDir,emptyOutDir:true,sourcemap:false}
 };
}
