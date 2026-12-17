// Real production build with only isolated test inputs. Never contact providers.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {APPROVED_PRODUCTION_IDENTITY as id,APPROVED_PRODUCTION_BRANCH} from '../portal-server/production-boundary.mjs';
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!(/^(BITO_CONNECT_|VITE_|PORTAL_|SUPABASE_|PG|VERCEL)/.test(k))));
const sha='a'.repeat(40);
function doc(n,title){const text='Isolated build fixture: '+title;return {releaseId:'10000000-0000-4000-8000-00000000000'+n,version:1,hash:createHash('sha256').update(text).digest('hex'),title,text}}
Object.assign(env,{VERCEL:'1',VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',VERCEL_PROJECT_ID:id.projectId,VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:APPROVED_PRODUCTION_BRANCH,VERCEL_GIT_COMMIT_SHA:sha,BITO_CONNECT_PRODUCTION_EXPECTED_COMMIT:sha,BITO_CONNECT_PRODUCTION_ENABLED:'true',BITO_CONNECT_PRODUCTION_CRM_REF:id.crmProjectRef,BITO_CONNECT_PRODUCTION_EXTERNAL_REF:id.externalProjectRef,BITO_CONNECT_PRODUCTION_ORIGIN:id.portalOrigin,BITO_CONNECT_PRODUCTION_CRM_POOLER_HOST:id.crmPoolerHost,BITO_CONNECT_PRODUCTION_EXTERNAL_POOLER_HOST:id.externalPoolerHost,BITO_CONNECT_PRODUCTION_SELLER_WORKSPACE_ENABLED:'true',BITO_CONNECT_PRODUCTION_REGISTRATION_MODE:'regular',BITO_CONNECT_PRODUCTION_INGRESS_SECRET:'a'.repeat(64),BITO_CONNECT_PRODUCTION_EXTERNAL_PUBLISHABLE_KEY:'sb_publishable_isolated_build_only',BITO_CONNECT_PRODUCTION_LEGAL_DOCUMENTS:JSON.stringify({terms:doc(1,'Voorwaarden'),privacy:doc(2,'Privacy')})});
const run=spawnSync(process.execPath,['connect-hosting/build.mjs'],{env,stdio:'inherit'});
if(run.status!==0)process.exit(run.status??1);
