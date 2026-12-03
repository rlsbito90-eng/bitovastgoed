import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {assertHostedPreviewIdentity,readHostedPreviewEnv} from '../portal-server/hosted-preview.mjs';
import {freshStagingPortInventory} from '../portal-server/fresh-staging-db.mjs';

const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..');
assertHostedPreviewIdentity(process.env);
if(process.env.BITO_CONNECT_CONNECTION_PROBE_ENABLED==='true')throw Error('Retired connection diagnostic must be disabled');
// Initial protected visual preview is explicitly closed. No registration,
// authentication email, external secret or server configuration needed.
// Actual auth can only be enabled by separately approved pilot variables.
const enabled=process.env.BITO_CONNECT_HOSTING_ENABLED==='true'&&process.env.BITO_CONNECT_BROWSER_AUTH_ENABLED==='true';
const env={...process.env,VITE_PORTAL_ENABLED:'false',VITE_CONNECT_EMAIL_PREFERENCES_ENABLED:'false',
 VITE_CONNECT_VERSIONED_TERMS_ENABLED:'false',VITE_CONNECT_ONBOARDING_NDA_ENABLED:'false'};
if(enabled){
 const {config}=readHostedPreviewEnv(process.env,freshStagingPortInventory());
 Object.assign(env,{VITE_PORTAL_ENABLED:'true',VITE_PORTAL_AUTH_URL:'https://'+config.external.projectRef+'.supabase.co',
 VITE_PORTAL_AUTH_PUBLISHABLE_KEY:config.external.publishableKey,PORTAL_INTERNAL_AUTH_URL:'https://'+config.crm.projectRef+'.supabase.co',
 VITE_CONNECT_VERSIONED_TERMS_ENABLED:'true',VITE_CONNECT_ONBOARDING_NDA_ENABLED:'true'});
}
const server=spawnSync(process.execPath,[resolve(here,'bundle-server.mjs')],{cwd:root,env,stdio:'inherit'});
if(server.status!==0)process.exit(server.status??1);
const result=spawnSync('npm',['run','build:portal','--','--outDir',resolve(here,'dist')],{cwd:root,env,stdio:'inherit'});
if(result.status!==0)process.exit(result.status??1);
