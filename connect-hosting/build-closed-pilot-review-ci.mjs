// Pure isolated CI build: no actual provider/hosting credentials.
import {spawnSync} from 'node:child_process';
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!(/^(BITO_CONNECT_|VITE_|PORTAL_|SUPABASE_|PG|VERCEL)/.test(k))));
Object.assign(env,{VERCEL:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_PROJECT_ID:'prj_QMx7ArR38iYAz1WApdqKYqWBOzkn',VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:'integration/connect-crm-20261208',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)});
Object.assign(env,{VERCEL_URL:'review.example.vercel.app',VITE_VERCEL_URL:'review.example.vercel.app',VITE_VERCEL_ENV:'preview',VITE_VERCEL_TARGET_ENV:'preview',VITE_VERCEL_GIT_COMMIT_SHA:env.VERCEL_GIT_COMMIT_SHA});
Object.assign(env,{VITE_VERCEL_PROJECT_ID:env.VERCEL_PROJECT_ID,VITE_VERCEL_GIT_PREVIOUS_SHA:'b'.repeat(40),VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG:'{}'});
const r=spawnSync(process.execPath,['connect-hosting/build.mjs'],{env,stdio:'inherit'});
if(r.status!==0)process.exit(r.status??1);
