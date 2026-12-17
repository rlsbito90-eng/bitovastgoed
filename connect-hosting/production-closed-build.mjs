// Closed normal application build. No preview composition, diagnostics,
// database access, user login or promotion. Activation needs separate release.
import {spawnSync} from 'node:child_process';
import {dirname,resolve,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readdir,readFile,mkdir,rm} from 'node:fs/promises';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {APPROVED_PRODUCTION_IDENTITY,APPROVED_PRODUCTION_TARGETS} from '../portal-server/production-boundary.mjs';
import {closedProductionEdgeApproved} from '../portal-server/closed-production-edge.mjs';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..');
const paths=Object.freeze(['/api/portal/account/status','/api/portal/aanbod','/api/portal/aanbod/detail','/api/portal/aanbod/brochure','/api/portal/aanbod/media','/api/portal/voorwaarden','/api/portal/akkoorden/registratie','/api/portal/akkoorden/registratie-pdf','/api/portal/akkoorden/platform','/api/portal/akkoorden/platform-pdf','/api/portal/akkoorden/object','/api/portal/akkoorden/historie','/api/portal/akkoorden/bewijs-pdf','/api/portal/voorkeuren','/api/verkoper/mandaat','/api/verkoper/dashboard','/api/verkoper/toegang-aanvragen','/api/verkoper/foto','/api/verkoper/berichten','/api/verkoper/objectaanmelding','/api/verkoper/objectaanmelding/bestanden']);
const retired={ENABLED:'false',COMMIT:'RETIRED',EXPIRES_MS:'0',TOKEN_SHA256:'RETIRED'};
const deny=()=>{throw Error('Closed production application build refused');};
export function assertClosedProductionBuild(env){
 const id=APPROVED_PRODUCTION_IDENTITY;
 if(APPROVED_PRODUCTION_TARGETS!==null||env.VERCEL!=='1'||env.VERCEL_ENV!=='production'||env.VERCEL_TARGET_ENV!=='production'||env.VERCEL_PROJECT_ID!==id.projectId||
 env.VERCEL_GIT_PROVIDER!=='github'||env.VERCEL_GIT_REPO_OWNER!=='rlsbito90-eng'||env.VERCEL_GIT_REPO_SLUG!=='bitovastgoed'||
 (env.VERCEL_GIT_COMMIT_REF!=='feat/connect-investor-ux-v1'&&!closedProductionEdgeApproved(env))||!(/^[a-f0-9]{40}$/).test(env.VERCEL_GIT_COMMIT_SHA??'')||
 env.BITO_CONNECT_PRODUCTION_ENABLED!=='false'||env.BITO_CONNECT_PRODUCTION_CRM_REF!==id.crmProjectRef||env.BITO_CONNECT_PRODUCTION_EXTERNAL_REF!==id.externalProjectRef||
 env.BITO_CONNECT_PRODUCTION_ORIGIN!==id.portalOrigin||env.BITO_CONNECT_PRODUCTION_CRM_POOLER_HOST!==id.crmPoolerHost||env.BITO_CONNECT_PRODUCTION_EXTERNAL_POOLER_HOST!==id.externalPoolerHost||
 Object.keys(env).some(k=>k.startsWith('BITO_CONNECT_')&&(/ACCEPTANCE|PREVIEW|CONNECTION_PROBE|UX_REVIEW/.test(k))&&env[k]!==undefined))deny();
 if(Object.keys(env).some(k=>k.startsWith('BITO_CONNECT_CLOSED_EDGE_'))&&!closedProductionEdgeApproved(env))deny();
 const prefix='BITO_CONNECT_PRODUCTION_PROOF_';
 if(Object.keys(env).some(k=>k.startsWith(prefix)&&(!Object.hasOwn(retired,k.slice(prefix.length))||env[k]!==retired[k.slice(prefix.length)])))deny();
 return true;
}
async function walk(dir){
 const found=[];
 for(const d of await readdir(dir,{withFileTypes:true})){
  const p=resolve(dir,d.name);
  if(d.isSymbolicLink())deny();
  if(d.isDirectory())found.push(...await walk(p));else found.push(p);
 }
 return found;
}
// A separately scoped, credential-free preview of the *closed* real application.
// Never accept production env, a different project, a proof or a live target.
// Vercel injects framework-prefixed copies of its public deployment metadata.
// Only exact, known non-secret mirrors of the system values may enter this
// closed build. They are stripped from the browser child environment below.
const publicVercelMetadata=new Set(['ENV','TARGET_ENV','URL','BRANCH_URL','PROJECT_PRODUCTION_URL','DEPLOYMENT_ID','GIT_PROVIDER','GIT_REPO_SLUG','GIT_REPO_OWNER','GIT_REPO_ID','GIT_COMMIT_REF','GIT_COMMIT_SHA','GIT_COMMIT_MESSAGE','GIT_COMMIT_AUTHOR_LOGIN','GIT_COMMIT_AUTHOR_NAME','GIT_PULL_REQUEST_ID']);
function forbiddenReviewVariable(k,env){
 if(env[k]===undefined||!(/^(BITO_CONNECT_|VITE_|PORTAL_|SUPABASE_|PG)/.test(k)))return false;
 if(k.startsWith('VITE_VERCEL_')&&publicVercelMetadata.has(k.slice('VITE_VERCEL_'.length))&&typeof env[k.slice(5)]==='string'&&env[k]===env[k.slice(5)])return false;
 // Observed on the actual protected Vercel Preview. These three keys are
 // generated platform metadata, not Connect configuration; the browser
 // child process removes all VITE_* keys before its explicit config projection.
 if(k==='VITE_VERCEL_PROJECT_ID'&&env[k]===APPROVED_PRODUCTION_IDENTITY.projectId)return false;
 if(k==='VITE_VERCEL_GIT_PREVIOUS_SHA'&&typeof env[k]==='string'&&(/^[a-f0-9]{40}$/.test(env[k])||env[k]==='')&&(env.VERCEL_GIT_PREVIOUS_SHA===undefined||env[k]===env.VERCEL_GIT_PREVIOUS_SHA))return false;
 if(k==='VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG'&&typeof env[k]==='string'&&env[k].length<=65536)return false;
 return true;
}
export function assertClosedPilotReviewBuild(env){
 const id=APPROVED_PRODUCTION_IDENTITY;
 if(APPROVED_PRODUCTION_TARGETS!==null||env.VERCEL!=='1'||env.VERCEL_ENV!=='preview'||env.VERCEL_TARGET_ENV!=='preview'||env.VERCEL_PROJECT_ID!==id.projectId||
 env.VERCEL_GIT_PROVIDER!=='github'||env.VERCEL_GIT_REPO_OWNER!=='rlsbito90-eng'||env.VERCEL_GIT_REPO_SLUG!=='bitovastgoed'||
 !['integration/connect-crm-20261208','feat/connect-external-v2-20261213'].includes(env.VERCEL_GIT_COMMIT_REF)||!(/^[a-f0-9]{40}$/).test(env.VERCEL_GIT_COMMIT_SHA??''))deny();
 const rejected=Object.keys(env).filter(k=>forbiddenReviewVariable(k,env));
 if(rejected.length){
  // Report names of standard config keys only, never any environment values.
  const names=rejected.filter(k=>/^[A-Z][A-Z0-9_]{0,100}$/.test(k)).sort();
  throw Error('Closed pilot review rejected configuration names: '+names.join(',')+(names.length===rejected.length?'':' [other names omitted]'));
 }
 return true;
}
export async function buildClosedPilotReview(env){
 assertClosedPilotReviewBuild(env);
 await buildClosedApplication(env,'preview');
}
export async function buildClosedProduction(env){
 assertClosedProductionBuild(env);
 await buildClosedApplication(env,closedProductionEdgeApproved(env)?'production-edge':'normal');
}
// The normal operational build is reachable only after the existing source
// release, deployment, edge and official legal-document checks all pass.
// It builds the actual portal, never a visual-review or acceptance console.
export async function buildApprovedProduction(env){
 const dir=resolve(here,'generated');
 await mkdir(dir,{recursive:true});
 const configFile=resolve(dir,'production-browser-release.mjs');
 let browser;
 try{
  await build({entryPoints:[resolve(here,'production-browser-release.ts')],outfile:configFile,bundle:true,platform:'node',target:'node22',format:'esm',sourcemap:false,logLevel:'warning'});
  const {productionBrowserEnvironment}=await import(pathToFileURL(configFile).href);
  browser=productionBrowserEnvironment(env);
 }finally{await rm(configFile,{force:true});}
 await buildClosedApplication(env,'active',browser);
}
async function buildClosedApplication(env,mode='normal',browserProjection){
 const expected=paths.map(p=>p.slice(1)+'.js').sort();
 const actual=(await walk(resolve(here,'api'))).map(p=>relative(here,p).replaceAll('\\','/')).sort();
 assert.deepEqual(actual,expected,'Unexpected external API inventory');
 // Same fixed external wrappers used by hosted preview; different server
 // bundle and no preview constructor in the production entry.
 for(const p of actual){
  const source=await readFile(resolve(here,p),'utf8');
  const expectedImport=relative(dirname(resolve(here,p)),resolve(here,'generated/server.mjs')).replaceAll('\\','/');
  assert.equal(source.trim(),"import {fetchConnectPreview} from '"+expectedImport+"';\nexport default {fetch:fetchConnectPreview};");
 }
 const output=resolve(here,'generated/server.mjs');
 const built=await build({entryPoints:[resolve(here,mode==='preview'?'production-closed-review-entry.ts':mode==='production-edge'?'production-closed-edge-entry.ts':'production-closed-entry.ts')],outfile:output,bundle:true,metafile:true,
  platform:'node',target:'node22',format:'esm',tsconfig:resolve(here,'tsconfig.json'),alias:{'@':resolve(root,'src')},
  banner:{js:"import {createRequire as __connectCreateRequire} from 'node:module'; const require=__connectCreateRequire(import.meta.url);"},sourcemap:false,logLevel:'warning'});
 for(const p of Object.keys(built.metafile.inputs))if(/(?:^|\/)(?:connect-proof-hosting|connect-ux-review)\/|(?:^|\/)production-connection-proof\.mjs$|(?:^|\/)hosted-preview\.mjs$/.test(p.replaceAll('\\','/')))deny();
 if(mode!=='preview'&&Object.keys(built.metafile.inputs).some(p=>p.endsWith('external-edge-review.mjs')))deny();
 if((mode==='normal'||mode==='active')&&Object.keys(built.metafile.inputs).some(p=>p.endsWith('closed-production-edge.mjs')))deny();
 if(mode==='production-edge'&&Object.keys(built.metafile.inputs).some(p=>/node_modules\/(?:postgres|@supabase)\/|production-db\.mjs$|production-server\.ts$|connectExternalComposition\.ts$/.test(p.replaceAll('\\\\','/'))))deny();
 // Advisory snapshot 2026-12-17, checked against actual emitted server code.
 const reviewedPackages=["@hono/node-server","@humanfs/node","@lovable.dev/mcp-js","@modelcontextprotocol/sdk","@tailwindcss/typography","@tootallnate/once","@typescript-eslint/eslint-plugin","@typescript-eslint/parser","@typescript-eslint/type-utils","@typescript-eslint/typescript-estree","@typescript-eslint/utils","@vitest/mocker","baseline-browser-mapping","brace-expansion","browserslist","esbuild","flatted","form-data","js-yaml","minimatch","postcss-selector-parser","semver","typescript-eslint","vitest","ws"];
 const emittedModules=Object.values(built.metafile.outputs).flatMap(o=>Object.entries(o.inputs).filter(([,m])=>m.bytesInOutput>0).map(([id])=>'/'+id.replaceAll('\\','/')));
 const advisoryMatches=reviewedPackages.filter(name=>emittedModules.some(id=>id.includes('/node_modules/'+name+'/')));
 assert.equal(advisoryMatches.length,0,'Unreviewed advisory package in external server output: '+advisoryMatches.join(', '));
 // The bundle must not pull any of these packages as runtime externals either.
 const runtimeImports=Object.values(built.metafile.outputs).flatMap(o=>o.imports.filter(i=>i.external).map(i=>i.path));
 const externalMatches=reviewedPackages.filter(name=>runtimeImports.some(id=>id===name||id.startsWith(name+'/')));
 assert.equal(externalMatches.length,0,'Unreviewed advisory package in external server imports: '+externalMatches.join(', '));
 console.log('PASS: external server output excludes all 25 advisory package names');
 const m=await import(pathToFileURL(output).href);
 assert.deepEqual(Object.keys(m),['fetchConnectPreview']);
 if(mode!=='active')for(const path of [...paths,'/api/proof','/api/internal/connect/accounts']){
  const r=await m.fetchConnectPreview(new Request(APPROVED_PRODUCTION_IDENTITY.portalOrigin+path,{method:'POST',headers:{Origin:APPROVED_PRODUCTION_IDENTITY.portalOrigin}}));
  assert.equal(r.status,503);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.deepEqual(await r.json(),{ok:false});
 }
 // Build from the real browser application with login disabled. Strip all
 // portal/Vite/server credentials from the child process, never project
 // secrets into the client. The Vite config explicitly sets config=null.
 const browserEnv=Object.fromEntries(Object.entries(env).filter(([k])=>!(/^(BITO_CONNECT_|VITE_|PORTAL_|SUPABASE_|PG)/.test(k))));
 Object.assign(browserEnv,mode==='active'?browserProjection:{VITE_PORTAL_ENABLED:'false',VITE_CONNECT_EMAIL_PREFERENCES_ENABLED:'false',VITE_CONNECT_VERSIONED_TERMS_ENABLED:'false',VITE_CONNECT_ONBOARDING_NDA_ENABLED:'false',VITE_CONNECT_SELLER_WORKSPACE_ENABLED:'false'});
 const run=spawnSync('npm',['run','build:portal','--','--outDir',resolve(here,'dist')],{cwd:root,env:browserEnv,stdio:'inherit'});
 if(run.status!==0)throw Error('Closed browser build failed');
 const files=await walk(resolve(here,'dist'));
 assert(files.some(p=>p===resolve(here,'dist/index.html')));
 assert(!files.some(p=>/\.map$|service-worker|sw\.js$|manifest\.json$|(?:^|\/)server\.mjs$|(?:^|\/)proof\.mjs$/i.test(p)));
 const body=(await Promise.all(files.filter(p=>/\.(html|js|css|json|txt)$/i.test(p)).map(p=>readFile(p,'utf8')))).join('\n');
 const markers=[['internal CRM project reference',APPROVED_PRODUCTION_IDENTITY.crmProjectRef],...(mode==='active'?[]:[['external project reference',APPROVED_PRODUCTION_IDENTITY.externalProjectRef]]),['secret key prefix','sb_secret_'],['internal API path','/api/internal/connect/'],['proof API path','/api/proof'],['private password configuration name','BITO_CONNECT_PRODUCTION_PORT_PASSWORDS'],['private canary','synthetic-private-canary']];
 // The official Supabase browser SDK classifies key formats using
 // .startsWith('sb_secret_'). Only that exact, empty-prefix predicate is
 // harmless; any other occurrence (including a populated key) still fails.
 const stripSdkPrefixPredicate=source=>source.replace(/\.startsWith\((["'])sb_secret_\1\)/g,'');
 assert.equal(stripSdkPrefixPredicate('key.startsWith("sb_secret_")').includes('sb_secret_'),false);
 assert.equal(stripSdkPrefixPredicate("key.startsWith('sb_secret_')").includes('sb_secret_'),false);
 for(const sample of ['"sb_secret_example_private_canary"','key.startsWith("sb_secret_example_private_canary")','"sb_secret_"','"sb_secret_"+"example_private_canary"'])assert(stripSdkPrefixPredicate(sample).includes('sb_secret_'),'Secret scanner regression');
 const matches=markers.filter(([label,marker])=>(mode==='active'&&label==='secret key prefix'?stripSdkPrefixPredicate(body):body).includes(marker)).map(([label])=>label);
 assert.equal(matches.length,0,'Private runtime marker in browser bundle: '+matches.join(', '));
 assert(body.includes('Bito Connect'));
 console.log(mode==='active'?'PASS: approved production application bundle, 21 external wrappers, projected public config':'PASS: closed production application bundle, 21 external wrappers, default-denied API, isolated browser output');
}
