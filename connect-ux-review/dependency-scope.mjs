// Review-only dependency inventory of the enabled external frontend and
// the actual Connect server entry. No hosted credentials, deployment or DB.
import {build as viteBuild} from 'vite';
import {build as serverBuild} from 'esbuild';
import {readFile,mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temp=await mkdtemp(path.join(tmpdir(),'connect-dependency-review-'));
const out=path.join(root,'audit-artifacts');
await mkdir(out,{recursive:true});
const browser=new Set(),server=new Set(),external=new Set();
function packageName(file){
 const normalized=file.replaceAll('\\','/');
 const match=normalized.match(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)(?:\/|$)/g);
 if(!match?.length)return null;
 return match.at(-1).replace(/^\/?node_modules\//,'').replace(/\/$/,'');
}
function add(set,id){const pkg=packageName(id);if(pkg)set.add(pkg);}
try{
 Object.assign(process.env,{VITE_PORTAL_ENABLED:'true',VITE_PORTAL_AUTH_URL:'https://abcdefghijklmnopqrst.supabase.co',VITE_PORTAL_AUTH_PUBLISHABLE_KEY:'sb_publishable_connect_canary',PORTAL_INTERNAL_AUTH_URL:'https://zyxwvutsrqponmlkjihg.supabase.co',VITE_CONNECT_EMAIL_PREFERENCES_ENABLED:'true',VITE_CONNECT_VERSIONED_TERMS_ENABLED:'true',VITE_CONNECT_ONBOARDING_NDA_ENABLED:'true'});
 await viteBuild({configFile:path.join(root,'vite.portal.config.ts'),build:{outDir:temp,emptyOutDir:true},plugins:[{name:'connect-dependency-review',generateBundle(_,bundle){for(const chunk of Object.values(bundle)){if(chunk.type==='chunk')for(const [id,m] of Object.entries(chunk.modules))if(m.renderedLength>0)add(browser,id);}}}]});
 // Mirror connect-hosting/bundle-server.mjs; use its actual entry and tsconfig.
 // No import/execution of the generated server and no connection to Supabase.
 const result=await serverBuild({entryPoints:[path.join(root,'connect-hosting/server.ts')],outfile:path.join(temp,'server.mjs'),bundle:true,write:false,metafile:true,platform:'node',target:'node22',format:'esm',tsconfig:path.join(root,'connect-hosting/tsconfig.json'),alias:{'@':path.join(root,'src')},banner:{js:"import {createRequire as __connectCreateRequire} from 'node:module'; const require=__connectCreateRequire(import.meta.url);"},sourcemap:false,logLevel:'warning'});
 for(const output of Object.values(result.metafile.outputs)){
  for(const [id,data] of Object.entries(output.inputs))if(data.bytesInOutput>0)add(server,id);
  for(const i of output.imports)if(i.external)external.add(i.path);
 }
 if(!browser.has('react')||!browser.has('@supabase/supabase-js')||!server.has('postgres'))throw Error('Incomplete enabled runtime inventory');
 const readAudit=async name=>JSON.parse(await readFile(path.join(out,name),'utf8'));
 const prod=await readAudit('production.json'),backend=await readAudit('portal-server.json');
 const findings=Object.entries({...prod.vulnerabilities,...backend.vulnerabilities}).map(([name,v])=>({name,severity:v.severity,browser:browser.has(name),server:server.has(name),external:[...external].some(p=>p===name||p.startsWith(name+'/')),buildTool:name==='esbuild'}));
 const report={browser:[...browser].sort(),server:[...server].sort(),external:[...external].sort(),findings,serverAudit:backend.metadata.vulnerabilities,limitations:'Package-name inventory only; does not establish exploitability, cover Vercel platform dependencies, or replace advisory review. esbuild is separately considered a build-time dependency.'};
 await writeFile(path.join(out,'connect-runtime-scope.json'),JSON.stringify(report,null,2)+'\n');
 console.log('CONNECT_RUNTIME_SCOPE',JSON.stringify(report));
}finally{await rm(temp,{recursive:true,force:true});}
