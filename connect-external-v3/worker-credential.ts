// systemd supplies one root-owned JSON credential, isolated from other lanes.
// The build injects the actual source revision; the operator pins its expected
// revision separately in the credential. Never read credentials from argv.
import {readFileSync,statSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
declare const __BITO_DOCUMENT_WORKER_COMMIT__:string;
const prefix='BITO_CONNECT_DOCUMENT_WORKER_';
type Lane='scan'|'transfer';
const common=['ENABLED','CRM_REF','EXTERNAL_REF','POOLER_HOST','EXPECTED_COMMIT','CRM_CA'];
const extra=['STORAGE_SUBJECT','STORAGE_PUBLISHABLE_KEY','STORAGE_EMAIL','STORAGE_PASSWORD'];
const deny=()=>{throw Error('Document worker credential configuration rejected');};
export function validateWorkerCredential(lane:Lane,value:unknown,commit:string){
 if(lane!=='scan'&&lane!=='transfer')deny();
 if(!/^[a-f0-9]{40}$/.test(commit)||!value||typeof value!=='object'||Array.isArray(value))deny();
 const record=value as Record<string,unknown>;
 const keys=[...common,lane.toUpperCase()+'_PASSWORD',...(lane==='transfer'?extra:[])].map(k=>prefix+k);
 if(Object.keys(record).sort().join(',')!==keys.sort().join(',')||keys.some(k=>typeof record[k]!=='string'||!(record[k] as string).length))deny();
 if(record[prefix+'EXPECTED_COMMIT']!==commit||record[prefix+'ENABLED']!=='true')deny();
 return Object.freeze({...record,[prefix+'COMMIT']:commit}) as Record<string,string>;
}
export function loadWorkerCredential(lane:Lane){
 if(typeof __BITO_DOCUMENT_WORKER_COMMIT__!=='string')deny();
 if(Object.keys(process.env).some(k=>k.startsWith(prefix)||k.startsWith('BITO_CONNECT_PRODUCTION_')||k.startsWith('BITO_CONNECT_INTERNAL_')||k==='VERCEL'))deny();
 const dir=process.env.CREDENTIALS_DIRECTORY;
 if(!dir||!isAbsolute(dir))deny();
 const path=join(dir,'worker-config');
 const stat=statSync(path);if(!stat.isFile()||stat.size<2||stat.size>98304)deny();
 let value:unknown;try{value=JSON.parse(readFileSync(path,'utf8'));}catch{deny();}
 return validateWorkerCredential(lane,value,__BITO_DOCUMENT_WORKER_COMMIT__);
}
