import assert from 'node:assert/strict';
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {freshStagingPortInventory,FRESH_HTTP_DB_KINDS,FRESH_ALL_DB_KINDS} from '../../portal-server/fresh-staging-db.mjs';

// Produce an evidence index, never a migration, credential file or deployment.
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_HEAD_REF,'feat/investeerdersportal-fundering');
const event=JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH,'utf8'));
const pr=event.pull_request;
assert.equal(pr.number,656);
assert.equal(pr.head.ref,'feat/investeerdersportal-fundering');
assert.equal(pr.base.ref,'main');
const hash=s=>createHash('sha256').update(s).digest('hex');
const shaPattern=/^[0-9a-f]{40}$/;
const checkout=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
for(const sha of [checkout,pr.head.sha,pr.base.sha,process.env.GITHUB_SHA])assert.match(sha,shaPattern);
assert.equal(checkout,process.env.GITHUB_SHA);
const dir='portal-ci-artifacts/v1-release',visual='portal-ci-artifacts/v1-visual';
const json=async name=>JSON.parse(await readFile(join(dir,name),'utf8'));
const cfg=JSON.parse(await readFile('vercel.json','utf8'));
assert.equal(cfg.git.deploymentEnabled[pr.head.ref],false);
const manifest=await json('fresh-candidate-manifest.json');
assert.equal(manifest.count,26);
assert.equal(manifest.files.length,26);
for(const entry of manifest.files){
 assert.match(entry.name,/^[a-z0-9-]+\.sql$/);
 const body=await readFile(join('docs/portal/migration-candidates',entry.name));
 assert.equal(hash(body),entry.sha256,entry.name);
 assert.equal(body.length,entry.bytes,entry.name);
}
const review=await readFile(join(dir,'fresh-candidate-schema-review.sql'));
assert.equal(hash(review),manifest.sha256);
assert.match(review.toString(),/^-- REVIEW ONLY:[^\n]+\n[^\n]+\n\\quit\n/);
const physical=await json('fresh-physical-evidence.json');
assert.equal(physical.commit,checkout);
const inventory=freshStagingPortInventory();
assert.equal(FRESH_HTTP_DB_KINDS.length,17);
assert.equal(FRESH_ALL_DB_KINDS.length,22);
assert.equal(physical.roles.length,22);
assert.deepEqual(physical.roles.map(r=>r.kind).sort(),Object.keys(inventory).sort());
for(const role of physical.roles){
 assert.equal(role.role,inventory[role.kind].role);
 assert.equal(role.functions.length,inventory[role.kind].queries.length);
}
assert.equal(physical.acceptance.length,9);
// Bind the separated A–F review artifacts to this exact verified checkout.
const migrationPackages=await json('migration-packages-A-F-review.json');
assert.equal(migrationPackages.checkout,checkout);
assert.equal(String(migrationPackages.runId),process.env.GITHUB_RUN_ID);
assert.equal(migrationPackages.releaseApproved,false);
assert.equal(migrationPackages.decision,'NO-GO');
assert.deepEqual(migrationPackages.packages.map(p=>p.id),['A','B','C','D','E','F']);
assert.deepEqual(migrationPackages.packages.slice(0,5).flatMap(p=>p.sources),manifest.files.map(e=>e.name));
const packageNames=['migration-packages-A-F-review.json'];
for(const p of migrationPackages.packages.slice(0,5)){
 assert.match(p.file,/^[A-E]-[a-z-]+\.sql\.txt$/);
 const content=await readFile(join(dir,p.file));
 assert.equal(hash(content),p.sha256);
 assert.ok(content.toString().startsWith('-- REVIEW ONLY;'));
 packageNames.push(p.file);
}
const f=migrationPackages.packages[5];
assert.equal(f.physicalRoleCount,22);
assert.deepEqual(f.artifacts.map(a=>a.file),['fresh-crm-authorization-review.json','fresh-auth-authorization-review.json','fresh-physical-evidence.json']);
for(const a of f.artifacts){
 const bytes=await readFile(join(dir,a.file));assert.equal(hash(bytes),a.sha256);assert.equal(bytes.length,a.bytes);
 if(a.file!=='fresh-physical-evidence.json')packageNames.push(a.file);
}
const screenshots=(await readdir(visual)).filter(f=>/\.png$/.test(f)).sort();
for(const prefix of ['01-','02-','03-','04-','05-','06-','07-','08-','09-','10-','11-','12-'])assert.ok(screenshots.some(f=>f.startsWith(prefix)),prefix);
const restore=await json('fresh-restore-evidence.json');
assert.equal(restore.checkout,checkout);
assert.equal(restore.releaseApproved,false);
assert.deepEqual(restore.databases.map(d=>[d.source,d.restored]),[['portal_ci','portal_restore_ci'],['portal_auth_ci','portal_auth_restore_ci']]);
for(const flag of ['rowDigestsMatch','sourceUnchanged','closedPortal','restoredSessionsCleared','selectedAclChecks','allTransportEffectiveRightsMatch','privateFunctionBodiesMatch','brochureConstraintBoundariesMatch','oldSessionsDenied','reviewedCatalogsMatch'])assert.equal(restore[flag],true,flag);
const restoreCatalogDiagnostic=await json('fresh-restore-catalog-diagnostic.json');
assert.equal(restoreCatalogDiagnostic.checkout,checkout);
assert.equal(restoreCatalogDiagnostic.releaseApproved,false);
assert.deepEqual(restoreCatalogDiagnostic.checks.map(c=>c.kind),['crm','auth']);
assert.ok(restoreCatalogDiagnostic.checks.every(c=>c.match===true&&c.differenceCount===0&&c.differences.length===0));
const sourceParity=await json('crm-source-parity-evidence.json');
assert.equal(sourceParity.checkout,checkout);
assert.equal(sourceParity.database,'portal_restore_ci');
assert.equal(sourceParity.releaseApproved,false);
assert.equal(sourceParity.nativeEnums,3);
assert.equal(sourceParity.requiredFields,15);
assert.equal(sourceParity.removedFixtureLabels,6);
for(const flag of ['additionalWriteDefaults','typedMediaAndConfidentiality','scopedActor','bidReplayAndFollowup','noDelivery','rollbackVerified'])assert.equal(sourceParity[flag],true,flag);
const dependencyAudit=await json('npm-audit-summary.json');
const dependencyCandidate=await json('remediation-candidate-verification.json');
assert.equal(dependencyAudit.releaseApproved,false);
assert.equal(dependencyCandidate.releaseApproved,false);
assert.equal(dependencyCandidate.applied,false);
assert.ok(['passed','not-passed'].includes(dependencyCandidate.status));
if(dependencyCandidate.commit!==null)assert.equal(dependencyCandidate.commit,checkout);
if(dependencyCandidate.status==='passed'){
 assert.equal(dependencyCandidate.commit,checkout);
 assert.equal(dependencyCandidate.checks.length,7+1);
 assert.ok(dependencyCandidate.checks.every(c=>c.status==='passed'));
}
const files=[];
for(const [folder,names] of [[dir,['fresh-candidate-manifest.json','fresh-candidate-schema-review.sql','candidate-tables.json','catalog.json','migration-review.json','fresh-physical-evidence.json','fresh-restore-evidence.json','fresh-restore-catalog-diagnostic.json','crm-source-parity-evidence.json','npm-audit-summary.json','remediation-candidate-summary.json','remediation-candidate-verification.json',...packageNames]],[visual,[...screenshots,'browser-brochure.pdf']]]){
 for(const name of names){const bytes=await readFile(join(folder,name));assert.ok(bytes.length>0);files.push({path:join(folder,name),bytes:bytes.length,sha256:hash(bytes)});}
}
const report={
 format:1,scope:'synthetic CI evidence; not production authorization',checkout,head:pr.head.sha,base:pr.base.sha,pr:pr.number,
 runId:process.env.GITHUB_RUN_ID,
 migrationCandidates:26,physicalRoles:22,httpPorts:17,reviewFiles:files,
 gates:[
 {id:'G1',status:'partial',evidence:'database/Chromium/physical acceptance passed on this checkout; independent Verify and owner visual review must also be confirmed'},
 {id:'G2',status:'open',required:'actual authorized catalog reconciliation and reviewed formal migrations'},
 {id:'G3',status:'open',required:'actual CRM consumers, RLS/RPC/Storage and security review'},
 {id:'G4',status:'open',required:'approved separate auth/CRM targets, actual identity/session checks, TLS and host routing'},
 {id:'G5',status:'open',required:'immutable real storage, independently validated content scanning and media acceptance'},
 {id:'G6',status:'open',required:'explicitly approved legal texts and retention'},
 {id:'G7',status:'open',required:'authorized operational pilot, worker schedules and mail decision; explicit owner release'}
 ],
 restoreReview:restore,
 sourceParityReview:sourceParity,
 dependencyReview:{baseline:dependencyAudit.reports,candidateStatus:dependencyCandidate.status,candidateCounts:dependencyCandidate.counts??null,remaining:dependencyCandidate.remaining,applied:false,releaseApproved:false},
 branchDeploymentDisabled:true,releaseApproved:false,decision:'NO-GO'
};
await writeFile(join(dir,'release-evidence-index.json'),JSON.stringify(report,null,2)+'\n');
console.log('PASS: release evidence bound to checkout, 26 ordered candidate hashes, 22 isolated roles and 12+ browser images; production remains NO-GO');
