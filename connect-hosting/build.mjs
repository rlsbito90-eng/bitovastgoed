import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {visualReviewBranch,buildVisualReview} from './visual-review.mjs';
import {branchV3,buildVisualV3} from './visual-review-v3.mjs';

const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..');
// The production project's isolated preview uses the same closed application
// entry. It cannot inherit production config, create sessions or promote.
if(process.env.VERCEL_PROJECT_ID==='prj_QMx7ArR38iYAz1WApdqKYqWBOzkn'&&process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_TARGET_ENV==='preview'){
 const {buildClosedPilotReview}=await import('./production-closed-build.mjs');
 await buildClosedPilotReview(process.env);process.exit(0);
}
// Production is never allowed to fall through into preview or synthetic mode.
if(process.env.VERCEL_ENV==='production'||process.env.VERCEL_TARGET_ENV==='production'||process.env.VERCEL_PROJECT_ID==='prj_QMx7ArR38iYAz1WApdqKYqWBOzkn'){
 const {buildClosedProduction,buildApprovedProduction}=await import('./production-closed-build.mjs');
 if(process.env.BITO_CONNECT_PRODUCTION_ENABLED==='true')await buildApprovedProduction(process.env);
 else await buildClosedProduction(process.env);
 process.exit(0);
}
if(process.env.VERCEL_GIT_COMMIT_REF===branchV3){await buildVisualV3(process.env);process.exit(0);}
if(process.env.VERCEL_GIT_COMMIT_REF===visualReviewBranch){await buildVisualReview(process.env);process.exit(0);}
// The visual review must not even load database or hosted runtime modules.
const {assertHostedPreviewIdentity,readHostedExternalBrowserConfig}=await import('../portal-server/hosted-preview.mjs');
const {freshStagingPortInventory}=await import('../portal-server/fresh-staging-db.mjs');
assertHostedPreviewIdentity(process.env);
if(process.env.BITO_CONNECT_CONNECTION_PROBE_ENABLED==='true')throw Error('Retired connection diagnostic must be disabled');
// Initial protected visual preview is explicitly closed. No registration,
// authentication email, external secret or server configuration needed.
// Actual auth can only be enabled by separately approved pilot variables.
const enabled=process.env.BITO_CONNECT_HOSTING_ENABLED==='true'&&process.env.BITO_CONNECT_BROWSER_AUTH_ENABLED==='true';
const env={...process.env,VITE_PORTAL_ENABLED:'false',VITE_CONNECT_EMAIL_PREFERENCES_ENABLED:'false',
 VITE_CONNECT_VERSIONED_TERMS_ENABLED:'false',VITE_CONNECT_ONBOARDING_NDA_ENABLED:'false'};
if(enabled)readHostedExternalBrowserConfig(process.env,freshStagingPortInventory())??(()=>{throw Error('Explicit external acceptance scope required');})();
const server=spawnSync(process.execPath,[resolve(here,'bundle-server.mjs')],{cwd:root,env,stdio:'inherit'});
if(server.status!==0)process.exit(server.status??1);
const args=enabled?['exec','--','vite','build','--config',resolve(here,'acceptance-vite.config.mjs')]:['run','build:portal','--','--outDir',resolve(here,'dist')];
const result=spawnSync('npm',args,{cwd:root,env,stdio:'inherit'});
if(result.status!==0)process.exit(result.status??1);
