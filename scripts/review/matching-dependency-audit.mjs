// Read-only audit; output one short row per package to avoid log truncation.
// Report full and runtime-only results separately. Preview is not release approval.
import {spawnSync} from 'node:child_process';
for(const [scope,args] of [['all',[]],['runtime',['--omit=dev']]]){
 const r=spawnSync('npm',['audit',...args,'--json'],{encoding:'utf8',timeout:45000,maxBuffer:4194304});
 try{
  const a=JSON.parse(r.stdout);
  if(!a.vulnerabilities||!a.metadata?.vulnerabilities)throw Error('audit unavailable');
  console.log('BITO_DEPENDENCY_AUDIT_COUNTS '+scope+' '+JSON.stringify(a.metadata.vulnerabilities));
  for(const [name,v] of Object.entries(a.vulnerabilities)){
   console.log('BITO_DEPENDENCY_AUDIT_PACKAGE '+scope+' '+JSON.stringify({name,severity:v.severity,direct:v.isDirect,range:v.range,fixAvailable:v.fixAvailable,advisories:v.via.filter(x=>typeof x==='object').map(x=>({id:x.source,url:x.url,range:x.range}))}));
  }
 }catch{console.log('BITO_DEPENDENCY_AUDIT unavailable '+scope+'; review required before release');}
}
