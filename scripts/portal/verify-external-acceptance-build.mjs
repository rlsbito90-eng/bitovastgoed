import assert from 'node:assert/strict';
import {rootCertificates} from 'node:tls';
import {mkdtemp,readdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {build} from 'vite';
import {HOSTED_HTTP_KINDS} from '../../portal-server/hosted-preview.mjs';
const project='prj_c1Y9znOjf4LXIJlig25Kzpugs445',sha='a'.repeat(40);
const raw={crmPublishableKey:'sb_publishable_crm_fixture',externalPublishableKey:'sb_publishable_external_fixture',externalSecret:'sb_secret_external_fixture',crmCA:rootCertificates[0],externalCA:rootCertificates[0],passwords:Object.fromEntries(HOSTED_HTTP_KINDS.map((k,i)=>[k,(i+1).toString(16).padStart(64,'0')]))};
Object.assign(process.env,{VERCEL:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_PROJECT_ID:project,VERCEL_URL:'connect-fixture.vercel.app',VERCEL_PROJECT_PRODUCTION_URL:'connect-prod-fixture.vercel.app',VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:'feat/investeerdersportal-fundering',VERCEL_GIT_COMMIT_SHA:sha,BITO_CONNECT_EXPECTED_COMMIT:sha,BITO_CONNECT_VERCEL_PROJECT_ID:project,BITO_CONNECT_HOSTING_ENABLED:'true',BITO_CONNECT_INGRESS_HMAC_KEY:'c'.repeat(64),BITO_CONNECT_STAGING_CONFIG:JSON.stringify(raw),BITO_CONNECT_CRM_PREVIEW_ORIGIN:'https://crm-fixture.vercel.app',BITO_CONNECT_EXTERNAL_ACCEPTANCE_ENABLED:'true',BITO_CONNECT_EXTERNAL_ACCEPTANCE_SUBJECT:'b1700000-0000-4000-8000-000000000003',BITO_CONNECT_EXTERNAL_ACCEPTANCE_EXPIRES:new Date(Date.now()+3600000).toISOString()});
const out=await mkdtemp(join(tmpdir(),'bito-external-build-'));
try{
 await build({configFile:resolve('connect-hosting/acceptance-vite.config.mjs'),build:{outDir:out,emptyOutDir:true}});
 const html=await readFile(join(out,'index.html'),'utf8');
 assert.match(html,/Investeerdersacceptatie/);assert.match(html,/connect-investor-test@example.invalid/);
 const assets=await readdir(join(out,'assets'));
 assert.ok(assets.some(f=>f.endsWith('.js')));
 assert.ok(!assets.some(f=>f.endsWith('.map')));
 const js=(await Promise.all(assets.filter(f=>f.endsWith('.js')).map(f=>readFile(join(out,'assets',f),'utf8')))).join('\n');
 assert.ok(js.includes(raw.externalPublishableKey));
 assert.ok(js.includes('qjidjzhqftohhfuqlsbj'));
 for(const marker of [raw.crmPublishableKey,raw.externalSecret,'omdxaxicsolspjzbsjfb','/api/internal/connect/accounts','/api/portal/aanbod'])assert.ok(!js.includes(marker),'unexpected browser configuration or route');
 console.log('PASS: isolated external password acceptance bundle exposes only the intended provider and account-status route');
}finally{await rm(out,{recursive:true,force:true});}
