import {spawnSync} from 'node:child_process';
import {mkdir,rm,copyFile,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
export const branchV3='feat/connect-external-v2-20261213';
export function assertV3Review(env){
 if(env.VERCEL!=='1'||env.VERCEL_ENV!=='preview'||env.VERCEL_TARGET_ENV!=='preview'||env.VERCEL_PROJECT_ID!=='prj_c1Y9znOjf4LXIJlig25Kzpugs445'||env.VERCEL_GIT_PROVIDER!=='github'||env.VERCEL_GIT_REPO_OWNER!=='rlsbito90-eng'||env.VERCEL_GIT_REPO_SLUG!=='bitovastgoed'||env.VERCEL_GIT_COMMIT_REF!==branchV3||!/^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA??'')||Object.keys(env).some(k=>(k.startsWith('BITO_CONNECT_')||k.startsWith('VITE_CONNECT_')||k==='VITE_PORTAL_ENABLED')&&k.endsWith('_ENABLED')&&env[k]==='true'))throw Error('Closed V3 preview identity or flags rejected');
}
export async function buildVisualV3(env){
 assertV3Review(env);
 const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..');
 const clean=Object.fromEntries(['PATH','HOME','TMPDIR','TMP','TEMP','CI','LANG','LC_ALL'].filter(k=>env[k]!==undefined).map(k=>[k,env[k]]));
 const child=spawnSync(process.execPath,[resolve(root,'connect-external-v2/build.mjs')],{cwd:root,env:clean,stdio:'inherit'});
 if(child.status!==0)throw Error('V3 synthetic build failed');
 await rm(resolve(here,'dist'),{recursive:true,force:true});await mkdir(resolve(here,'dist'),{recursive:true});await copyFile(resolve(root,'review-artifacts/Bito-Connect-V2-review.html'),resolve(here,'dist/index.html'));
 await mkdir(resolve(here,'generated'),{recursive:true});
 await writeFile(resolve(here,'generated/server.mjs'),"export const fetchConnectPreview=async()=>new Response(JSON.stringify({ok:false}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}});\n");
 console.log('PASS closed V3 synthetic hosted review; API disabled');
}
