// Pure isolated CI build: no actual provider/hosting credentials.
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {assertClosedPilotReviewBuild} from './production-closed-build.mjs';
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!(/^(BITO_CONNECT_|VITE_|PORTAL_|SUPABASE_|PG|VERCEL)/.test(k))));
Object.assign(env,{VERCEL:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_PROJECT_ID:'prj_QMx7ArR38iYAz1WApdqKYqWBOzkn',VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:'integration/connect-crm-20261208',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)});
Object.assign(env,{VERCEL_URL:'review.example.vercel.app',VITE_VERCEL_URL:'review.example.vercel.app',VITE_VERCEL_ENV:'preview',VITE_VERCEL_TARGET_ENV:'preview',VITE_VERCEL_GIT_COMMIT_SHA:env.VERCEL_GIT_COMMIT_SHA});
Object.assign(env,{VITE_VERCEL_PROJECT_ID:env.VERCEL_PROJECT_ID,VITE_VERCEL_GIT_PREVIOUS_SHA:'b'.repeat(40),VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG:'{}'});
// Both approved source lines may build a closed preview; no other branch,
// production target, project, secret or activation setting may enter.
assert.equal(assertClosedPilotReviewBuild(env),true);
const latest={...env,VERCEL_GIT_COMMIT_REF:'feat/connect-external-v2-20261213'};
assert.equal(assertClosedPilotReviewBuild(latest),true);
for(const override of [{VERCEL_GIT_COMMIT_REF:'main'},{VERCEL_ENV:'production'},{VERCEL_TARGET_ENV:'production'},{VERCEL_PROJECT_ID:'prj_c1Y9znOjf4LXIJlig25Kzpugs445'},{BITO_CONNECT_PRODUCTION_ENABLED:'true'},{BITO_CONNECT_PRODUCTION_PORT_PASSWORDS:'test-only-not-a-credential'},{SUPABASE_SERVICE_ROLE_KEY:'test-only-not-a-credential'},{VITE_PORTAL_ENABLED:'true'}])assert.throws(()=>assertClosedPilotReviewBuild({...latest,...override}));
const r=spawnSync(process.execPath,['connect-hosting/build.mjs'],{env:latest,stdio:'inherit'});
if(r.status!==0)process.exit(r.status??1);

// Second build exercises exact production-only closed diagnostic entry.
const now=Date.now();
const prod=Object.fromEntries(Object.entries(env).filter(([k])=>!k.startsWith('VITE_')));
Object.assign(prod,{VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',VERCEL_URL:'bito-connect-production-review-bitovastgoed.vercel.app',BITO_CONNECT_PRODUCTION_ENABLED:'false',BITO_CONNECT_PRODUCTION_CRM_REF:'vyjocdlwfxrblusfngfq',BITO_CONNECT_PRODUCTION_EXTERNAL_REF:'qjidjzhqftohhfuqlsbj',BITO_CONNECT_PRODUCTION_ORIGIN:'https://connect.bitovastgoed.nl',BITO_CONNECT_PRODUCTION_CRM_POOLER_HOST:'aws-1-eu-north-1.pooler.supabase.com',BITO_CONNECT_PRODUCTION_EXTERNAL_POOLER_HOST:'aws-1-eu-north-1.pooler.supabase.com',BITO_CONNECT_CLOSED_EDGE_COMMIT:env.VERCEL_GIT_COMMIT_SHA,BITO_CONNECT_CLOSED_EDGE_START_MS:String(now-1000),BITO_CONNECT_CLOSED_EDGE_EXPIRES_MS:String(now+1200000)});
const stage=spawnSync(process.execPath,['connect-hosting/build.mjs'],{env:prod,stdio:'inherit'});
if(stage.status!==0)process.exit(stage.status??1);
