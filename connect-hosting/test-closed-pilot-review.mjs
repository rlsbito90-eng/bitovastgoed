import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertClosedPilotReviewBuild,assertClosedProductionBuild} from './production-closed-build.mjs';
import {APPROVED_PRODUCTION_IDENTITY,APPROVED_PRODUCTION_TARGETS} from '../portal-server/production-boundary.mjs';
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_PROJECT_ID:APPROVED_PRODUCTION_IDENTITY.projectId,VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:'integration/connect-crm-20261208',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)};
test('exact protected project preview, no runtime credentials',()=>{assert.equal(APPROVED_PRODUCTION_TARGETS,null);assert.equal(assertClosedPilotReviewBuild(env),true);assert.throws(()=>assertClosedProductionBuild(env))});
test('refuses other projects, branch, environment and all portal credentials or flags',()=>{
 for(const patch of [{VERCEL_ENV:'production'},{VERCEL_TARGET_ENV:'production'},{VERCEL_PROJECT_ID:'prj_other'},{VERCEL_GIT_COMMIT_REF:'main'},{VERCEL_GIT_COMMIT_SHA:'head'},{VERCEL_GIT_REPO_OWNER:'other'},{BITO_CONNECT_PRODUCTION_ENABLED:'false'},{BITO_CONNECT_PRODUCTION_PORT_PASSWORDS:'synthetic'},{VITE_PORTAL_ENABLED:'false'},{SUPABASE_URL:'synthetic'},{PGPASSWORD:'synthetic'},{BITO_CONNECT_PRODUCTION_PILOT_SUBJECTS:'[]'}])assert.throws(()=>assertClosedPilotReviewBuild({...env,...patch}));
});
