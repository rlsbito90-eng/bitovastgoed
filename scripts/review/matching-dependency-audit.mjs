// Read-only npm audit diagnostic for the existing dependency findings.
// Never run audit fix automatically. No package names from the report are
// interpreted as commands. The preview build must not imply audit clearance.
import {spawnSync} from 'node:child_process';
const r=spawnSync('npm',['audit','--json'],{encoding:'utf8',timeout:45000,maxBuffer:4194304});
try{
 const a=JSON.parse(r.stdout);
 if(!a.vulnerabilities||!a.metadata?.vulnerabilities)throw Error('audit unavailable');
 const rows=Object.entries(a.vulnerabilities).map(([name,v])=>({name,severity:v.severity,direct:v.isDirect,range:v.range,fixAvailable:!!v.fixAvailable,advisories:v.via.filter(x=>typeof x==='object').map(x=>({id:x.source,title:x.title,url:x.url,range:x.range}))}));
 console.log('BITO_DEPENDENCY_AUDIT '+JSON.stringify({counts:a.metadata.vulnerabilities,findings:rows}));
}catch{console.log('BITO_DEPENDENCY_AUDIT unavailable; review required before release');}
