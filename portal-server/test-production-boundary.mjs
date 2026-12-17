import assert from 'node:assert/strict';
import {test} from 'node:test';
import {APPROVED_PRODUCTION_IDENTITY,APPROVED_PRODUCTION_TARGETS,validateProductionRelease,makeProductionBoundary,PRODUCTION_DOCUMENT_UPLOAD_APPROVED,isProductionSellerWorkspacePath,isSellerWorkspacePath} from './production-boundary.mjs';
// Exact owner-approved identities and verified pooler pins. No external service is contacted.
const targets=Object.freeze({...APPROVED_PRODUCTION_IDENTITY});
const commit='a'.repeat(40);
const env=Object.freeze({VERCEL:'1',VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',VERCEL_PROJECT_ID:targets.projectId,VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:'main',VERCEL_GIT_COMMIT_SHA:commit,BITO_CONNECT_PRODUCTION_EXPECTED_COMMIT:commit,BITO_CONNECT_PRODUCTION_ENABLED:'true',BITO_CONNECT_PRODUCTION_CRM_REF:targets.crmProjectRef,BITO_CONNECT_PRODUCTION_EXTERNAL_REF:targets.externalProjectRef,BITO_CONNECT_PRODUCTION_ORIGIN:targets.portalOrigin,BITO_CONNECT_PRODUCTION_CRM_POOLER_HOST:targets.crmPoolerHost,BITO_CONNECT_PRODUCTION_EXTERNAL_POOLER_HOST:targets.externalPoolerHost});
test('hypothetical exact approved target identity passes pure validation only',()=>{
 assert.deepEqual(validateProductionRelease(env,targets),{...targets,commit});
 assert.equal(APPROVED_PRODUCTION_TARGETS,null);
 assert.throws(()=>validateProductionRelease(env,APPROVED_PRODUCTION_TARGETS));
});
test('deployment mismatch, branch, disabled and any preview flags rejected',()=>{
 for(const patch of [{VERCEL:'0'},{VERCEL_ENV:'preview'},{VERCEL_TARGET_ENV:'preview'},{VERCEL_PROJECT_ID:'prj_otherProject123'},{VERCEL_GIT_PROVIDER:'gitlab'},{VERCEL_GIT_REPO_OWNER:'other'},{VERCEL_GIT_REPO_SLUG:'other'},{VERCEL_GIT_COMMIT_REF:'feat/connect-investor-ux-v1'},{VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)},{BITO_CONNECT_PRODUCTION_EXPECTED_COMMIT:'b'.repeat(40)},{BITO_CONNECT_PRODUCTION_EXPECTED_COMMIT:undefined},{BITO_CONNECT_PRODUCTION_ENABLED:'false'},{BITO_CONNECT_PRODUCTION_CRM_REF:'omdxaxicsolspjzbsjfb'},{BITO_CONNECT_PRODUCTION_EXTERNAL_REF:'zzzzzzzzzzzzzzzzzzzz'},{BITO_CONNECT_PRODUCTION_ORIGIN:'https://other.invalid'},{BITO_CONNECT_EXTERNAL_ACCEPTANCE_ENABLED:'false'},{BITO_CONNECT_UX_REVIEW_COMMIT:commit},{BITO_CONNECT_CONNECTION_PROBE_ENABLED:'false'}])assert.throws(()=>validateProductionRelease({...env,...patch},targets));
});
test('known CRM or synthetic targets cannot be substituted even with matching env',()=>{
 for(const externalProjectRef of [targets.crmProjectRef,'omdxaxicsolspjzbsjfb','zzzzzzzzzzzzzzzzzzzz','xfygspvpeugxowxbcvnm','ljudxyrqoifhfikueric'])assert.throws(()=>validateProductionRelease({...env,BITO_CONNECT_PRODUCTION_EXTERNAL_REF:externalProjectRef},{...targets,externalProjectRef}));
 for(const projectId of ['prj_FictionalProduction01','prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh','prj_c1Y9znOjf4LXIJlig25Kzpugs445','prj_yqF0AaRVQoEIFSI5ggpds58pEkyM'])assert.throws(()=>validateProductionRelease({...env,VERCEL_PROJECT_ID:projectId},{...targets,projectId}));
 for(const portalOrigin of ['https://connect.example.invalid',targets.crmOrigin,'https://www.bitovastgoed.nl','http://connect.example.invalid','https://synthetic.vercel.app','https://localhost','https://connect.example.invalid/path'])assert.throws(()=>validateProductionRelease({...env,BITO_CONNECT_PRODUCTION_ORIGIN:portalOrigin},{...targets,portalOrigin}));
});
test('unapproved runtime always denies without constructing activation or handler calls',async()=>{
 let calls=0;
 const boundary=makeProductionBoundary({env,readActivation:async()=>{calls++;return true},handle:async()=>{calls++;return new Response('unreachable')}});
 for(const path of ['/api/portal/account/status','/api/portal/aanbod','/api/portal/voorwaarden','/api/verkoper/mandaat','/api/internal/connect/accounts']){
 const r=await boundary(new Request(targets.portalOrigin+path,{method:'POST',headers:{Origin:targets.portalOrigin}}));
 assert.equal(r.status,503);assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert.deepEqual(await r.json(),{ok:false});
 }
 assert.equal(calls,0);
});

test('exact approved pooler hosts are independently pinned; arbitrary hosts denied',()=>{
 for(const field of ['crmPoolerHost','externalPoolerHost']){
  const key=field==='crmPoolerHost'?'BITO_CONNECT_PRODUCTION_CRM_POOLER_HOST':'BITO_CONNECT_PRODUCTION_EXTERNAL_POOLER_HOST';
  assert.throws(()=>validateProductionRelease({...env,[key]:'aws-9-eu-north-1.pooler.supabase.com'},targets));
  for(const host of ['aws-0-eu-north-1.pooler.supabase.com','localhost','aws-0-eu-north-1.pooler.supabase.com.evil.invalid','db.'+targets.crmProjectRef+'.supabase.co'])assert.throws(()=>validateProductionRelease({...env,[key]:host},{...targets,[field]:host}));
 }
});

test('canonical CRM origin is the exact verified Vercel alias, not the marketing website or a preview',()=>{
 assert.equal(targets.crmOrigin,'https://bitovastgoed.vercel.app');
 for(const crmOrigin of ['https://bitovastgoed.nl','https://www.bitovastgoed.nl','https://bitovastgoed-git-main-bitovastgoed.vercel.app','https://bitovastgoed.vercel.app.evil.invalid'])assert.throws(()=>validateProductionRelease(env,{...targets,crmOrigin}));
});
test('first operational launch retains seller intake and conversations but denies the document route',()=>{
 assert.equal(PRODUCTION_DOCUMENT_UPLOAD_APPROVED,false);
 for(const path of ['/api/verkoper/dashboard','/api/verkoper/toegang-aanvragen','/api/verkoper/objectaanmelding','/api/verkoper/berichten','/api/verkoper/foto'])assert.equal(isProductionSellerWorkspacePath(path),true);
 assert.equal(isSellerWorkspacePath('/api/verkoper/objectaanmelding/bestanden'),true);
 assert.equal(isProductionSellerWorkspacePath('/api/verkoper/objectaanmelding/bestanden'),false);
});
