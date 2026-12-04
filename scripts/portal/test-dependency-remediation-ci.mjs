import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
// Review only, no dependency change in the checkout, no deployment.
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_HEAD_REF,'feat/investeerdersportal-fundering');
const out=resolve('portal-ci-artifacts/v1-release');
const reportPath=join(out,'remediation-candidate-verification.json');
const report={scope:'disposable candidate; not applied or production approved',commit:null,status:'unavailable',checks:[],remaining:[],applied:false,releaseApproved:false};
const temp=mkdtempSync(join(tmpdir(),'bito-dep-verify-'));
const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:'true',GITHUB_ACTIONS:'true',GITHUB_HEAD_REF:'feat/investeerdersportal-fundering'};
const step=(name,command,args,timeout=120000,cwd=temp)=>{
 const r=spawnSync(command,args,{cwd,env,timeout,stdio:'inherit'});
 const ok=!r.error&&r.status===0;
 report.checks.push({name,status:ok?'passed':'failed',exitCode:r.status??null});
 if(!ok)throw Error(name+' failed');
};
try{
 const summary=JSON.parse(readFileSync(join(out,'remediation-candidate-summary.json'),'utf8'));
 if(summary.status!=='review-only')throw Error('Candidate unavailable');
 const audit=JSON.parse(readFileSync(join(out,'remediation-candidate-audit.json'),'utf8'));
 report.remaining=Object.entries(audit.vulnerabilities??{}).map(([name,v])=>({name,severity:v.severity,isDirect:v.isDirect,fixAvailable:v.fixAvailable===false?false:v.fixAvailable===true?true:{name:v.fixAvailable?.name,version:v.fixAvailable?.version,isSemVerMajor:v.fixAvailable?.isSemVerMajor}}));
 report.counts=audit.metadata.vulnerabilities;
 console.log('Remaining candidate dependency findings:',JSON.stringify(report.remaining));
 const revision=spawnSync('git',['rev-parse','HEAD'],{encoding:'utf8',timeout:10000});
 assert.equal(revision.status,0);
 report.commit=revision.stdout.trim();
 assert.match(report.commit,/^[a-f0-9]{40}$/);
 // Copy tracked source without .git, local environment files or node_modules.
 // Never run the candidate against the actual hosted project.
 step('tracked source snapshot','bash',['-o','pipefail','-c','git archive --format=tar HEAD | tar -xf - -C "$1"','candidate',temp],30000,process.cwd());
 report.manifestHashes={};
 for(const file of ['package.json','package-lock.json']){
  const candidate=join(out,'remediation-candidate-'+file+'.txt');
  copyFileSync(candidate,join(temp,file));
  report.manifestHashes[file]=createHash('sha256').update(readFileSync(candidate)).digest('hex');
 }
 const legacyPath=join(temp,'supabase/functions/mcp/index.ts');
 const legacyDigest=createHash('sha256').update(readFileSync(legacyPath)).digest('hex');
 step('locked candidate installation','npm',['ci','--ignore-scripts','--no-audit','--no-fund'],180000);
 step('TypeScript','npm',['exec','--','tsc','--noEmit'],120000);
 step('portal and CRM component tests','npm',['exec','--','vitest','run','src/lib/portal','src/components/portal','portal'],180000);
 step('CRM build','npm',['run','build'],180000);
 assert.equal(createHash('sha256').update(readFileSync(legacyPath)).digest('hex'),legacyDigest,'Normal CRM build rewrote legacy MCP Edge Function');
 report.legacyMcpUnchanged=true;
 step('Connect build','npm',['run','build:portal'],120000);
 step('candidate Chromium setup','npm',['exec','--','playwright','install','chromium'],120000);
 step('compiled CRM browser regression','node',['connect-crm-hosting/test-full-crm-build.mjs'],180000);
 report.status='passed';
}catch(e){
 report.status='not-passed';
 console.log('::warning::Dependency candidate verification incomplete or failed; do not apply automatically');
}finally{
 rmSync(temp,{recursive:true,force:true});
 writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n');
 console.log('Dependency candidate compatibility:',report.status,JSON.stringify(report.checks));
}
