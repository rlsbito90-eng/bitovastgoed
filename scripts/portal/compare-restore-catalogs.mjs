import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const hash=v=>createHash('sha256').update(JSON.stringify(v)??'undefined').digest('hex');
// Top-level catalog entries are sets; column order is structural. ACL and
// policy role ordering alone is immaterial. Never normalize SQL text, owner,
// grantor, permissions, RLS, constraints or dependency identities.
function canonical(v,key=''){
 if(Array.isArray(v)){
  const a=v.map(x=>canonical(x));
  return ['acl','roles'].includes(key)?a.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b),'en')):a;
 }
 return v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k],k)])):v;
}
const identifiers={
 schemas:x=>x.name,roles:x=>x.name,memberships:x=>[x.member,x.role].join('|'),
 relations:x=>[x.schema,x.name].join('.'),functions:x=>x.signature,
 policies:x=>[x.schema,x.table,x.name].join('.'),constraints:x=>[x.schema,x.table,x.name].join('.'),
 indexes:x=>[x.schema,x.table,x.definition].join('|'),
 triggers:x=>[x.schema,x.table,x.name].join('.'),
 catalogDependencies:x=>[x.source,x.target,x.deptype].join('|'),
};
function index(a,key){
 assert.ok(Array.isArray(a),key+' must be an array');
 const m=new Map();
 for(const x of a){
  const id=identifiers[key](x);
  assert.ok(typeof id==='string'&&id.length>0&&id.length<16000,key+' invalid identity');
  assert.ok(!m.has(id),key+' duplicate identity');
  m.set(id,canonical(x));
 }
 return m;
}
export function compareCatalogs(source,restored,kind){
 assert.ok(['crm','auth'].includes(kind));
 assert.equal(source.database,kind==='crm'?'portal_ci':'portal_auth_ci');
 assert.equal(restored.database,kind==='crm'?'portal_restore_ci':'portal_auth_restore_ci');
 assert.equal(source.readOnly,'on');assert.equal(restored.readOnly,'on');
 assert.deepEqual(Object.keys(source).sort(),Object.keys(restored).sort());
 const differences=[],counts={};
 for(const key of Object.keys(source).sort()){
  if(key==='database')continue;
  if(!Object.hasOwn(identifiers,key)){
   if(hash(canonical(source[key]))!==hash(canonical(restored[key])))differences.push({collection:key,kind:'metadata',sourceHash:hash(source[key]),restoredHash:hash(restored[key])});
   continue;
  }
  const a=index(source[key],key),b=index(restored[key],key);
  counts[key]={source:a.size,restored:b.size};
  for(const id of [...new Set([...a.keys(),...b.keys()])].sort()){
   const x=a.get(id),y=b.get(id);
   if(x&&y&&hash(x)===hash(y))continue;
   // Hash identities for index definitions and dependency descriptions; no
   // SQL definitions, row data, secret values or raw ACLs in diagnostic logs.
   const identity=['indexes','catalogDependencies'].includes(key)?hash(id):id;
   const fields=x&&y?[...new Set([...Object.keys(x),...Object.keys(y)])].sort().filter(k=>hash(x[k])!==hash(y[k])):[];
   differences.push({collection:key,identity,kind:!x?'restored_only':!y?'source_only':'changed',fields,sourceHash:x?hash(x):null,restoredHash:y?hash(y):null});
  }
 }
 return {kind,counts,differenceCount:differences.length,differences,match:differences.length===0};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(process.env.GITHUB_HEAD_REF,'feat/investeerdersportal-fundering');
 const dir=process.env.RELEASE_REVIEW_DIR,temporary=process.env.RESTORE_CATALOGS;
 assert.equal(dir,'portal-ci-artifacts/v1-release');assert.ok(temporary);
 const read=p=>JSON.parse(readFileSync(p,'utf8'));
 const checks=['crm','auth'].map(kind=>compareCatalogs(read(join(dir,'fresh-'+kind+'-authorization-review.json')),read(join(temporary,kind+'.json')),kind));
 const diagnostic={scope:'synthetic catalog differences; no dumps or row data',checkout:process.env.GITHUB_SHA,checks,releaseApproved:false};
 writeFileSync(join(dir,'fresh-restore-catalog-diagnostic.json'),JSON.stringify(diagnostic,null,2)+'\n');
 for(const c of checks){
  console.log('Restore catalog '+c.kind+': '+c.differenceCount+' differences');
  if(!c.match)console.log(JSON.stringify(c.differences.slice(0,20)));
 }
 assert.ok(checks.every(c=>c.match),'Restored authorization catalog differs; see synthetic diagnostics');
 const path=join(dir,'fresh-restore-evidence.json'),evidence=read(path);
 assert.equal(evidence.checkout,process.env.GITHUB_SHA);
 evidence.reviewedCatalogsMatch=true;
 writeFileSync(path,JSON.stringify(evidence,null,2)+'\n');
 console.log('PASS: restored reviewed CRM and Auth authorization catalogs match source');
}
