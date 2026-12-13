import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const temp=await mkdtemp(path.join(tmpdir(),'bito-connect-review-'));
try{
 await build({configFile:false,root,base:'./',publicDir:false,resolve:{alias:{'@':path.resolve(root,'../src')}},plugins:[react()],build:{outDir:temp,emptyOutDir:true,sourcemap:false,target:'es2022',rollupOptions:{output:{inlineDynamicImports:true}}}});
 let html=await readFile(path.join(temp,'index.html'),'utf8');
 const scripts=[...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/script>/g)];
 const styles=[...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>/g)];
 if(scripts.length!==1||styles.length!==1)throw Error('Unexpected offline assets');
 const load=async(match)=>{const file=path.resolve(temp,match[1]);if(!file.startsWith(temp+path.sep))throw Error('Unexpected asset path');return readFile(file,'utf8');};
 const js=await load(scripts[0]),css=await load(styles[0]);
 if(/<\/script/i.test(js)||/<\/style/i.test(css))throw Error('Unsafe inline asset');
 if(!js.includes('FICTIEVE OFFLINE DEMO')||!html.includes("connect-src 'none'"))throw Error('Fixture boundary missing');
 if(/supabase\.co|sb_secret_|service_role/.test(js))throw Error('Unexpected credential or live service in fixture');
 html=html.replace(scripts[0][0],()=>'<script type="module">'+js+'</script>').replace(styles[0][0],()=>'<style>'+css+'</style>');
 if(/<script\b[^>]*\bsrc=|<link\b[^>]*\bhref=/.test(html))throw Error('Non-inline dependency');
 const out=path.resolve(root,'../review-artifacts');
 await mkdir(out,{recursive:true});
 await writeFile(path.join(out,'Bito-Connect-V2-review.html'),html);
 console.log('Offline demo compiled without external dependencies');
}finally{await rm(temp,{recursive:true,force:true});}
