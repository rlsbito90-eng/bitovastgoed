import assert from 'node:assert/strict';
import {test} from 'node:test';
import {APPROVED_PRODUCTION_IDENTITY as id,APPROVED_PRODUCTION_TARGETS,APPROVED_PRODUCTION_BRANCH,PRODUCTION_DOCUMENT_UPLOAD_APPROVED,validateProductionRelease,makeProductionBoundary} from './production-boundary.mjs';
import {APPROVED_EXTERNAL_EDGE,makeExternalIngressKey} from './external-ingress.mjs';
import {createDocumentProductionDb} from './v3-production-seller-db.mjs';
const sha='a'.repeat(40);
const env={VERCEL:'1',VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',VERCEL_PROJECT_ID:id.projectId,VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:APPROVED_PRODUCTION_BRANCH,VERCEL_GIT_COMMIT_SHA:sha,BITO_CONNECT_PRODUCTION_EXPECTED_COMMIT:sha,BITO_CONNECT_PRODUCTION_ENABLED:'true',BITO_CONNECT_PRODUCTION_CRM_REF:id.crmProjectRef,BITO_CONNECT_PRODUCTION_EXTERNAL_REF:id.externalProjectRef,BITO_CONNECT_PRODUCTION_ORIGIN:id.portalOrigin,BITO_CONNECT_PRODUCTION_CRM_POOLER_HOST:id.crmPoolerHost,BITO_CONNECT_PRODUCTION_EXTERNAL_POOLER_HOST:id.externalPoolerHost,BITO_CONNECT_PRODUCTION_SELLER_WORKSPACE_ENABLED:'true'};
const req=(path,origin=id.portalOrigin,method='POST',host=id.portalOrigin)=>new Request(host+path,{method,headers:{Origin:origin}});
test('activation candidate pins exact production identity and dedicated release branch',()=>{
 assert.deepEqual(validateProductionRelease(env,APPROVED_PRODUCTION_TARGETS),{...id,commit:sha});
 for(const patch of [{VERCEL_GIT_COMMIT_REF:'main'},{VERCEL_GIT_COMMIT_REF:'integration/connect-crm-20261208'},{VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)},{VERCEL_TARGET_ENV:'preview'},{VERCEL_PROJECT_ID:'prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh'},{BITO_CONNECT_PRODUCTION_ENABLED:'false'},{BITO_CONNECT_PRODUCTION_EXPECTED_COMMIT:undefined},{BITO_CONNECT_CLOSED_EDGE_COMMIT:sha,BITO_CONNECT_CONNECTION_PROBE_ENABLED:'false'}])assert.throws(()=>validateProductionRelease({...env,...patch},APPROVED_PRODUCTION_TARGETS));
 assert.equal(APPROVED_EXTERNAL_EDGE,true);
 assert.equal(PRODUCTION_DOCUMENT_UPLOAD_APPROVED,false);
 for(const kind of ['scan','transfer'])assert.throws(()=>createDocumentProductionDb(kind,{BITO_CONNECT_DOCUMENT_WORKER_ENABLED:'true'}));
});
test('authoritative closed gate refuses every allowed route and never calls application',async()=>{
 let called=0;
 const boundary=makeProductionBoundary({env,readActivation:async()=>false,handle:async()=>{called++;return new Response('unreachable')}});
 for(const path of ['/api/portal/account/status','/api/portal/aanbod','/api/portal/akkoorden/registratie','/api/verkoper/dashboard','/api/verkoper/toegang-aanvragen','/api/verkoper/objectaanmelding','/api/verkoper/berichten']){
 const r=await boundary(req(path));assert.equal(r.status,503);assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert.deepEqual(await r.json(),{ok:false});
 }assert.equal(called,0);
});
test('even a hypothetical open gate preserves document, host, origin and internal-route boundaries',async()=>{
 let called=0;
 const boundary=makeProductionBoundary({env,readActivation:async()=>true,handle:async()=>{called++;return new Response(JSON.stringify({ok:true}),{headers:{'Content-Type':'application/json'}})}});
 const cases=[req('/api/verkoper/objectaanmelding/bestanden?intakeId=00000000-0000-0000-0000-000000000000'),req('/api/internal/connect/accounts'),req('/api/portal/account/status','https://foreign.invalid'),req('/api/portal/account/status',id.portalOrigin,'POST','https://example.vercel.app'),req('/api/portal/account/status',id.portalOrigin,'GET')];
 for(const r of cases)assert.ok([403,404,405,503].includes((await boundary(r)).status));
 assert.equal(called,0);
 for(const path of ['/api/portal/account/status','/api/verkoper/objectaanmelding','/api/verkoper/berichten'])assert.equal((await boundary(req(path))).status,200);
 assert.equal(called,3);
});
