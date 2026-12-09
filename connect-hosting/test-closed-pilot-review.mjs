import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertClosedPilotReviewBuild,assertClosedProductionBuild} from './production-closed-build.mjs';
import {APPROVED_PRODUCTION_IDENTITY,APPROVED_PRODUCTION_TARGETS} from '../portal-server/production-boundary.mjs';
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_PROJECT_ID:APPROVED_PRODUCTION_IDENTITY.projectId,VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:'integration/connect-crm-20261208',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)};
test('exact protected project preview, no runtime credentials',()=>{assert.equal(APPROVED_PRODUCTION_TARGETS,null);assert.equal(assertClosedPilotReviewBuild(env),true);assert.throws(()=>assertClosedProductionBuild(env))});
test('refuses other projects, branch, environment and all portal credentials or flags',()=>{
 for(const patch of [{VERCEL_ENV:'production'},{VERCEL_TARGET_ENV:'production'},{VERCEL_PROJECT_ID:'prj_other'},{VERCEL_GIT_COMMIT_REF:'main'},{VERCEL_GIT_COMMIT_SHA:'head'},{VERCEL_GIT_REPO_OWNER:'other'},{BITO_CONNECT_PRODUCTION_ENABLED:'false'},{BITO_CONNECT_PRODUCTION_PORT_PASSWORDS:'synthetic'},{VITE_PORTAL_ENABLED:'false'},{SUPABASE_URL:'synthetic'},{PGPASSWORD:'synthetic'},{BITO_CONNECT_PRODUCTION_PILOT_SUBJECTS:'[]'}])assert.throws(()=>assertClosedPilotReviewBuild({...env,...patch}));
});

test('accepts exact platform-injected public Vite metadata mirrors but never secret or arbitrary keys',()=>{
 const system={...env,VERCEL_URL:'example.vercel.app',VITE_VERCEL_URL:'example.vercel.app',VITE_VERCEL_ENV:'preview',VITE_VERCEL_TARGET_ENV:'preview',VITE_VERCEL_GIT_COMMIT_SHA:env.VERCEL_GIT_COMMIT_SHA};
 assert.equal(assertClosedPilotReviewBuild(system),true);
 for(const patch of [{VITE_VERCEL_URL:'wrong.vercel.app'},{VITE_VERCEL_OIDC_TOKEN:'synthetic',VERCEL_OIDC_TOKEN:'synthetic'},{VITE_VERCEL_CUSTOM:'synthetic',VERCEL_CUSTOM:'synthetic'},{VITE_PORTAL_AUTH_PUBLISHABLE_KEY:'synthetic'},{BITO_CONNECT_PRODUCTION_EXTERNAL_SECRET:'synthetic'}])assert.throws(()=>assertClosedPilotReviewBuild({...system,...patch}));
});

test('admits only three additional observed inert metadata keys; keeps project and revision restrictions',()=>{
 const observed={...env,VITE_VERCEL_PROJECT_ID:APPROVED_PRODUCTION_IDENTITY.projectId,VITE_VERCEL_GIT_PREVIOUS_SHA:'b'.repeat(40),VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG:'{}'};
 assert.equal(assertClosedPilotReviewBuild(observed),true);
 for(const patch of [{VITE_VERCEL_PROJECT_ID:'prj_other'},{VITE_VERCEL_GIT_PREVIOUS_SHA:'wrong'},{VERCEL_GIT_PREVIOUS_SHA:'c'.repeat(40)},{VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG:'a'.repeat(65537)},{BITO_CONNECT_PRODUCTION_PORT_PASSWORDS:'synthetic'},{VITE_VERCEL_SECRET:'synthetic'},{VITE_PORTAL_ENABLED:'true'}])assert.throws(()=>assertClosedPilotReviewBuild({...observed,...patch}));
});
