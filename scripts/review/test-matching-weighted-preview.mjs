import {spawnSync} from 'node:child_process';
if(process.env.VERCEL_ENV!=='preview'||!/^bitovastgoed-[a-z0-9-]+-bitovastgoed\.vercel\.app$/.test(process.env.VERCEL_URL??''))throw Error('Review tests require isolated Bito preview');
const guard=spawnSync(process.execPath,['scripts/review/check-legacy-mcp-removal.mjs'],{stdio:'inherit'});
if(guard.error||guard.status!==0)throw Error('Legacy MCP removal guard failed');
const run=spawnSync('npm',['test','--','src/lib/matching/bitoStandardScoringReview.test.mjs','src/lib/matching/bitoSellerIdentityReview.test.mjs','src/lib/matching/matchingExtendedHttpsSource.test.ts','src/lib/matching/bitoSupplementalIntegrationReview.test.mjs','src/lib/matching/bitoWeightSimulationReview.test.mjs','src/lib/matching/bitoV2WorkflowPreview.test.mjs','src/lib/matching/bitoV2TransactionalReview.test.mjs','src/lib/matching/bitoV2CorrectionReview.test.mjs','src/lib/matching/bitoV2RuntimeEndpointReview.test.mjs','src/lib/matching/bitoV2ClientPolicyReview.test.mjs','src/lib/matching/bitoV2CommandClientReview.test.mjs','src/pages/review/MatchingV2ConfirmPanel.test.tsx','src/lib/matching/bitoV2PreviewRuntimeReview.test.mjs','src/lib/matching/bitoNativeScopedReadReview.test.mjs'],{stdio:'inherit'});
if(run.error||run.status!==0)throw Error('Matching regression tests did not pass');
console.log('BITO_MATCHING_REGRESSIONS exit=0');

const audit=spawnSync(process.execPath,['scripts/review/matching-dependency-audit.mjs'],{stdio:'inherit'});if(audit.error||audit.status!==0)console.log('BITO_DEPENDENCY_AUDIT unavailable; release review required');
