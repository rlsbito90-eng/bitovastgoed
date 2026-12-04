import assert from 'node:assert/strict';
import test from 'node:test';
import {compareCatalogs} from './compare-restore-catalogs.mjs';
const catalog={scope:'synthetic test',database:'portal_ci',readOnly:'on',schemas:[{name:'private',owner:'postgres',acl:['b=U/postgres','a=U/postgres']}],roles:[{name:'worker',login:false}],memberships:[],relations:[{schema:'private',name:'table',owner:'postgres',rls:true,forceRls:false,acl:[],columns:[{name:'id',type:'uuid',required:true,acl:[]},{name:'value',type:'text',required:false,acl:[]}]}],functions:[{signature:'private.read()',owner:'worker',securityDefiner:true,searchPath:'search_path=""',acl:['worker=X/worker']}],policies:[{schema:'private',table:'table',name:'p',roles:['b','a'],using:'false',check:'false'}],constraints:[],indexes:[],triggers:[],catalogDependencies:[]};
function restored(){return {...structuredClone(catalog),database:'portal_restore_ci'};}
test('only order-insensitive metadata is normalized',()=>{
 const b=restored();b.schemas[0].acl.reverse();b.policies[0].roles.reverse();
 assert.equal(compareCatalogs(catalog,b,'crm').match,true);
 b.relations[0].columns.reverse();
 assert.deepEqual(compareCatalogs(catalog,b,'crm').differences[0].fields,['columns']);
});
test('authorization differences are never ignored',()=>{
 for(const [collection,mutate,field] of [['schemas',x=>x.acl.push('=U/postgres'),'acl'],['relations',x=>x.rls=false,'rls'],['functions',x=>x.owner='postgres','owner'],['functions',x=>x.securityDefiner=false,'securityDefiner'],['policies',x=>x.using='true','using'],['roles',x=>x.login=true,'login']]){
  const b=restored();mutate(b[collection][0]);const result=compareCatalogs(catalog,b,'crm');
  assert.equal(result.match,false);assert.equal(result.differenceCount,1);assert.deepEqual(result.differences[0].fields,[field]);
  assert.match(result.differences[0].sourceHash,/^[a-f0-9]{64}$/);
 }
});
test('missing entries, dependencies and duplicate identities fail closed',()=>{
 const b=restored();b.functions=[];b.catalogDependencies.push({source:'x',target:'y',deptype:'n'});
 const r=compareCatalogs(catalog,b,'crm');assert.equal(r.differenceCount,2);assert.equal(r.match,false);
 assert.match(r.differences.find(x=>x.collection==='catalogDependencies').identity,/^[a-f0-9]{64}$/);
 b.schemas.push(structuredClone(b.schemas[0]));assert.throws(()=>compareCatalogs(catalog,b,'crm'),/duplicate identity/);
});
