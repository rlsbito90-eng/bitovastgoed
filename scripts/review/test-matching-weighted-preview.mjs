import {spawnSync} from 'node:child_process';
if(process.env.VERCEL_ENV!=='preview'||!/^bitovastgoed-[a-z0-9-]+-bitovastgoed\.vercel\.app$/.test(process.env.VERCEL_URL??''))throw Error('Review tests require isolated Bito preview');
const run=spawnSync('npm',['test','--','src/lib/matching/bitoStandardScoringReview.test.mjs','src/lib/matching/bitoSellerIdentityReview.test.mjs','src/lib/matching/matchingExtendedHttpsSource.test.ts','src/lib/matching/bitoSupplementalIntegrationReview.test.mjs','src/lib/matching/bitoWeightSimulationReview.test.mjs','src/lib/matching/bitoV2WorkflowPreview.test.mjs','src/lib/matching/bitoV2TransactionalReview.test.mjs'],{stdio:'inherit'});
if(run.error||run.status!==0)throw Error('Matching regression tests did not pass');
