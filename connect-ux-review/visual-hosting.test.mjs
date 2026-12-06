import assert from 'node:assert/strict';
import {test} from 'node:test';
import {assertVisualReviewEnv,visualReviewBranch} from '../connect-hosting/visual-review.mjs';
const sha='a'.repeat(40);
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_PROJECT_ID:'prj_c1Y9znOjf4LXIJlig25Kzpugs445',BITO_CONNECT_VERCEL_PROJECT_ID:'prj_c1Y9znOjf4LXIJlig25Kzpugs445',VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_REPO_OWNER:'rlsbito90-eng',VERCEL_GIT_REPO_SLUG:'bitovastgoed',VERCEL_GIT_COMMIT_REF:visualReviewBranch,VERCEL_GIT_COMMIT_SHA:sha,BITO_CONNECT_UX_REVIEW_COMMIT:sha,VERCEL_URL:'synthetic-review.vercel.app',VERCEL_PROJECT_PRODUCTION_URL:'another.vercel.app',BITO_CONNECT_HOSTING_ENABLED:'false',BITO_CONNECT_BROWSER_AUTH_ENABLED:'false',BITO_CONNECT_EXTERNAL_ACCEPTANCE_ENABLED:'false',BITO_CONNECT_EXTERNAL_ACCEPTANCE_CHAIN_ENABLED:'false',BITO_CONNECT_CONNECTION_PROBE_ENABLED:'false'};
test('exact closed preview accepted',()=>assert.doesNotThrow(()=>assertVisualReviewEnv(env)));
test('production, wrong project, wrong commit, wrong branch and enabled gates rejected',()=>{
 for(const patch of [{VERCEL_ENV:'production'},{VERCEL_TARGET_ENV:'staging'},{VERCEL_PROJECT_ID:'prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh'},{BITO_CONNECT_UX_REVIEW_COMMIT:'b'.repeat(40)},{VERCEL_GIT_COMMIT_REF:'main'},{VERCEL_URL:env.VERCEL_PROJECT_PRODUCTION_URL},{BITO_CONNECT_HOSTING_ENABLED:'true'},{BITO_CONNECT_BROWSER_AUTH_ENABLED:'true'},{BITO_CONNECT_EXTERNAL_ACCEPTANCE_ENABLED:'true'},{BITO_CONNECT_EXTERNAL_ACCEPTANCE_CHAIN_ENABLED:'true'},{BITO_CONNECT_CONNECTION_PROBE_ENABLED:'true'},{BITO_CONNECT_CRM_HOSTING_ENABLED:'true'},{BITO_CONNECT_BROWSER_AUTH_ENABLED:undefined}])assert.throws(()=>assertVisualReviewEnv({...env,...patch}));
});
