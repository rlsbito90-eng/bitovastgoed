import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';

// Metadata-only comparison. Never executes SQL or connects to a database.
// Review output is not a migration or approval of the remaining runtime.
const dir='portal-ci-artifacts/v1-release/';
const candidates=JSON.parse(readFileSync(dir+'candidate-tables.json','utf8'));
const rehearsal=JSON.parse(readFileSync(dir+'catalog.json','utf8'));
assert.ok(Array.isArray(candidates)&&candidates.length===46);
assert.ok(Array.isArray(rehearsal.tables)&&rehearsal.tables.length>0&&Array.isArray(rehearsal.functions));
function index(items){
 const map=new Map();
 for(const item of items){assert.equal(typeof item.name,'string');assert.ok(!map.has(item.name));map.set(item.name,item);}
 return map;
}
const a=index(candidates),b=index(rehearsal.tables);
const differences=[];
for(const [name,table] of a){
 assert.equal(table.rls,true,'RLS missing: '+name);
 const final=b.get(name);
 if(!final){differences.push({table:name,kind:'candidate_only'});continue;}
 const ac=index(table.columns),bc=index(final.columns);
 for(const [column,c] of ac){
  const r=bc.get(column);
  if(!r)differences.push({table:name,column,kind:'candidate_column_only'});
  else if(c.type!==r.type||c.required!==r.required)differences.push({table:name,column,kind:'column_definition',candidate:{type:c.type,required:c.required},rehearsal:{type:r.type,required:r.required}});
 }
 for(const column of bc.keys())if(!ac.has(column))differences.push({table:name,column,kind:'rehearsal_column_only'});
}
for(const name of b.keys())if(!a.has(name))differences.push({table:name,kind:'rehearsal_only'});
const reviewFunctions=rehearsal.functions.map(f=>({
 signature:f.signature,owner:f.owner,securityDefiner:f.securityDefiner,
 fixtureColumns:f.referencesFixtureColumns,fixtureRoles:f.referencesFixtureRoles,
 browserExecute:f.browserExecute,executeGrants:f.executeGrants,
 reviewReasons:[
  ...(f.referencesFixtureColumns?['fixture_column_or_issuer']:[]),
  ...(f.referencesFixtureRoles?['fixture_role']:[]),
  ...(f.securityDefiner&&(f.ownerBypassRls||f.ownerSuperuser)?['privileged_definer_owner']:[]),
  ...(f.securityDefiner&&f.configuredSearchPath!=='search_path=""'?['review_search_path']:[]),
  ...(Object.values(f.browserExecute??{}).some(Boolean)?['review_execute_acl']:[])
 ]
}));
const report={scope:'disposable structural comparison; not production approval',candidateTableCount:a.size,rehearsalTableCount:b.size,differences,runtimeFunctionCount:reviewFunctions.length,runtimeFunctions:reviewFunctions,releaseApproved:false};
writeFileSync(dir+'migration-review.json',JSON.stringify(report,null,2)+'\n');
console.log('Migration review: '+a.size+' candidate tables, '+b.size+' rehearsal tables, '+differences.length+' structural differences, '+reviewFunctions.length+' functions to reconcile. Not a release approval.');
