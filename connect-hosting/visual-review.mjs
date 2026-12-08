// Deliberately separate from authenticated runtime and old chain acceptance.
// A visual review contains only the reviewed in-memory fixture, with no API.
import {spawnSync} from 'node:child_process';
import {mkdir,rm,copyFile,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const visualReviewBranch='feat/connect-investor-ux-v1';
export function assertVisualReviewEnv(env){
 const sha=/^[a-f0-9]{40}$/;
 if(env.VERCEL!=='1'||env.VERCEL_ENV!=='preview'||env.VERCEL_TARGET_ENV!=='preview'||
 env.VERCEL_PROJECT_ID!=='prj_c1Y9znOjf4LXIJlig25Kzpugs445'||
 env.BITO_CONNECT_VERCEL_PROJECT_ID!==env.VERCEL_PROJECT_ID||
 env.VERCEL_GIT_PROVIDER!=='github'||env.VERCEL_GIT_REPO_OWNER!=='rlsbito90-eng'||
 env.VERCEL_GIT_REPO_SLUG!=='bitovastgoed'||env.VERCEL_GIT_COMMIT_REF!==visualReviewBranch||
 !sha.test(env.VERCEL_GIT_COMMIT_SHA??'')||env.BITO_CONNECT_UX_REVIEW_COMMIT!==env.VERCEL_GIT_COMMIT_SHA||
 !/^[a-z0-9-]+\.vercel\.app$/.test(env.VERCEL_URL??'')||
 env.VERCEL_URL===env.VERCEL_PROJECT_PRODUCTION_URL||env.VERCEL_URL==='bitovastgoed.vercel.app'||
 ['BITO_CONNECT_HOSTING_ENABLED','BITO_CONNECT_BROWSER_AUTH_ENABLED','BITO_CONNECT_EXTERNAL_ACCEPTANCE_ENABLED','BITO_CONNECT_EXTERNAL_ACCEPTANCE_CHAIN_ENABLED','BITO_CONNECT_CONNECTION_PROBE_ENABLED'].some(k=>env[k]!=='false')||
 Object.keys(env).some(k=>k.startsWith('BITO_CONNECT_CRM_')&&k.endsWith('_ENABLED')&&env[k]==='true'))
 throw Error('Closed visual review identity or flags rejected');
}
export async function buildVisualReview(env){
 assertVisualReviewEnv(env);
 const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..');
 const output=resolve(here,'dist'),server=resolve(here,'generated');
 // Never pass project credentials, VITE flags, or provider config to fixture.
 const childEnv=Object.fromEntries(['PATH','HOME','TMPDIR','TMP','TEMP','CI','LANG','LC_ALL'].filter(k=>env[k]!==undefined).map(k=>[k,env[k]]));
 const child=spawnSync(process.execPath,[resolve(root,'connect-ux-review/build.mjs')],{cwd:root,env:childEnv,stdio:'inherit'});
 if(child.status!==0)throw Error('Closed visual review build failed');
 await rm(output,{recursive:true,force:true});await mkdir(output,{recursive:true});
 await copyFile(resolve(root,'review-artifacts/Bito-Connect-UX-review.html'),resolve(output,'index.html'));
 await mkdir(server,{recursive:true});
 // Existing Vercel handlers import this exact export. No database or auth
 // modules are imported; all verbs and paths unconditionally deny.
 await writeFile(resolve(server,'server.mjs'),"export const fetchConnectPreview=async()=>new Response(JSON.stringify({ok:false}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});\n");
 console.log('PASS: closed hosted visual review, synthetic interface only, API unconditionally disabled');
}
