import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import loadConfig from 'tailwindcss/loadConfig.js';
const here=fileURLToPath(new URL('.',import.meta.url)),root=resolve(here,'..');
const theme=loadConfig(resolve(root,'tailwind.config.ts'));
const mock=(name:string)=>resolve(here,name+'.tsx');
const panels=['ConnectPublicatieTab','ConnectInterestFollowup','ConnectAgreementHistory','ConnectRelationAgreements','ConnectAccountAdmin','ConnectTemplateAdmin'];
export default defineConfig({
 root:here,publicDir:false,envDir:here,envPrefix:'CONNECT_REVIEW_UNUSED_',
 define:Object.fromEntries(['NAVIGATION_V2','PUBLICATIE','ACCOUNT_ADMIN','TEMPLATES'].map(n=>['import.meta.env.VITE_CONNECT_'+n+'_ENABLED',JSON.stringify('true')])),
 resolve:{alias:[
 {find:'@/hooks/useAuth',replacement:mock('fixtures')},{find:'@/hooks/useDataStore',replacement:mock('fixtures')},{find:'@/lib/auth/offlinePreview',replacement:mock('fixtures')},
 ...panels.map(n=>({find:'@/components/portal/'+n,replacement:mock('panels/'+n)})),
 {find:'@',replacement:resolve(root,'src')}
 ]},
 css:{postcss:{plugins:[tailwindcss({...theme,content:[resolve(root,'src/pages/ConnectWorkspacePage.tsx'),resolve(root,'src/components/portal/ConnectNavigationLinks.tsx'),resolve(here,'**/*.tsx')]}),autoprefixer()]}},
 plugins:[react(),{name:'connect-review-isolation',enforce:'pre',transform(code,id){if(id===resolve(root,'src/index.css'))return code.replace(/@import url\([^\n]+\);/g,'');},generateBundle(_options,bundle){
  for(const item of Object.values(bundle)){if(item.type==='chunk'){for(const id of Object.keys(item.modules)){if(/supabase|production-server|portal-server|src\/hooks\/useAuth|src\/hooks\/useDataStore|src\/integrations\//i.test(id))this.error('Forbidden runtime in static review');}if(/sb_secret_|sb_publishable_|supabase\.co|\/api\/internal\/connect\//.test(item.code))this.error('Forbidden runtime reference in review output');}}
 }}],
 build:{outDir:resolve(here,'dist'),emptyOutDir:true,sourcemap:false}
});
