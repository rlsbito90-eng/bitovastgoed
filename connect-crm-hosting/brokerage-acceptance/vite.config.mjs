import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
import {resolve,relative} from 'node:path';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import theme from '../../tailwind.config.ts';
const root=fileURLToPath(new URL('.',import.meta.url)),repo=resolve(root,'../..');
function isolated(){
 return {name:'fictional-brokerage-isolation',enforce:'pre',
 transform(source,id){if(id.split('?')[0]===resolve(repo,'src/index.css'))return source.replace(/^@import url\(['"]https:\/\/fonts\.googleapis\.com\/[^\n]+;\s*/m,'');},
 generateBundle(_opts,bundle){
  for(const output of Object.values(bundle)){
   if(output.type!=='chunk')continue;
   for(const id of Object.keys(output.modules)){
    const p=relative(repo,id.replace(/^\0/,'').split('?')[0]).replaceAll('\\','/');
    if(/^(portal-server\/|src\/integrations\/|src\/hooks\/|src\/lib\/auth\/|src\/CrmProtectedApp|src\/App\.|api\/)/.test(p))this.error('Non-fictional runtime module: '+p);
   }
  }
 }};
}
export default defineConfig({root,base:'./',envDir:root,envPrefix:'BITO_BROKERAGE_FIXTURE_NO_EXPOSURE_',publicDir:false,plugins:[react(),isolated()],resolve:{alias:{'@':resolve(repo,'src')}},css:{postcss:{plugins:[tailwindcss({...theme,content:[resolve(repo,'src/**/*.{ts,tsx}'),resolve(root,'*.{ts,tsx,html}')]}),autoprefixer()]}},build:{outDir:resolve(root,'dist'),emptyOutDir:true,sourcemap:false},server:{host:'127.0.0.1'}});
