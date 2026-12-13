import assert from 'node:assert/strict';
import {test} from 'node:test';
import {OWN_PROOF_SQL,OWN_REFS_SQL,CRM_PROOF_SQL,CRM_REFS_SQL} from './production-legal-proof-queries.mjs';
import {assertProductionQuery,runProductionCommand} from './production-db.mjs';
import {assertInternalProductionQuery,runInternalProductionCommand} from './production-internal-db.mjs';
import {assertFreshStagingQuery} from './fresh-staging-db.mjs';
const ref='abcdefghijklmnopqrst',issuer='https://'+ref+'.supabase.co/auth/v1',id='20000000-0000-4000-8000-000000000001',own=[issuer,id,'test@example.invalid',id],staff=[id,id,id];
test('exact four production-only statements, wrong roles, parameters and legacy denied',()=>{
 for(const s of [OWN_PROOF_SQL,OWN_REFS_SQL]){
  assert.doesNotThrow(()=>assertProductionQuery('receipt',s,own,ref));
  for(const [k,q,v] of [['terms',s,own],['receipt',s+';',own],['receipt',s,[...own,id]],['receipt',s,['wrong',...own.slice(1)]],['receipt',s,[issuer,'invalid',own[2],id]],['receipt',s,[issuer,id,'BAD@example.invalid',id]],['receipt',s,[issuer,id,own[2],null]]])assert.throws(()=>assertProductionQuery(k,q,v,ref));
  assert.throws(()=>assertFreshStagingQuery('receipt',s,own));assert.throws(()=>assertInternalProductionQuery('history',s,own,'durable-v2'));
 }
 for(const s of [CRM_PROOF_SQL,CRM_REFS_SQL]){
  assert.doesNotThrow(()=>assertInternalProductionQuery('history',s,staff,'durable-v2'));
  assert.throws(()=>assertInternalProductionQuery('history',s,staff));assert.throws(()=>assertInternalProductionQuery('account',s,staff,'durable-v2'));assert.throws(()=>assertInternalProductionQuery('history',s,[id,id,'bad'],'durable-v2'));assert.throws(()=>assertInternalProductionQuery('history',s+';',staff,'durable-v2'));
  assert.throws(()=>assertFreshStagingQuery('history',s,staff));assert.throws(()=>assertProductionQuery('receipt',s,staff,ref));
 }
});
test('existing verified transaction checks exact role, does not replay proof command',async()=>{
 for(const [fn,args,role] of [[runProductionCommand,{kind:'receipt',externalProjectRef:ref,statement:OWN_PROOF_SQL,values:own},'bito_portal_receipt_reader'],[runInternalProductionCommand,{kind:'history',slot:'durable-v2',statement:CRM_PROOF_SQL,values:staff},'bito_portal_v2_history']]){
  const calls=[];let current='postgres';
  const begin=async f=>f({unsafe:async(s,v)=>{calls.push(s);if(s.includes('current_user'))return [{current_role:current,login_role:current,db:'postgres'}];if(s===args.statement)throw Error('dispatch error');return []}});
  await assert.rejects(fn({...args,begin}));assert.equal(calls.includes(args.statement),false);
  current=role;await assert.rejects(fn({...args,begin}));assert.equal(calls.filter(s=>s===args.statement).length,1);
 }
});

import {OPERATOR_PROFILE_SQL} from './production-operator-profile-queries.mjs';
test('operator profile SQL is confined to durable legal transport and exact parameter set',async()=>{
 const fields={legalName:'Fictieve Exploitant BV',place:'Teststad',address:'Teststraat 1',kvk:'12345678',contact:'contact@example.invalid',privacyContact:'privacy@example.invalid'};
 const read=[id,id],write=[id,id,0,JSON.stringify(fields),true];
 for(const [s,v] of [[OPERATOR_PROFILE_SQL.read,read],[OPERATOR_PROFILE_SQL.append,write]]){
  assert.doesNotThrow(()=>assertInternalProductionQuery('legal',s,v,'durable-v2'));
  assert.throws(()=>assertInternalProductionQuery('legal',s,v,'legacy'));
  assert.throws(()=>assertInternalProductionQuery('account',s,v,'durable-v2'));
  assert.throws(()=>assertInternalProductionQuery('legal',s+';',v,'durable-v2'));
  assert.throws(()=>assertFreshStagingQuery('legal',s,v));
 }
 for(const v of [[...write.slice(0,4),false],[id,id,-1,write[3],true],[id,id,0,JSON.stringify({...fields,approved:true}),true],[id,id,0,JSON.stringify({...fields,kvk:'1234567'}),true],[id,id,0,JSON.stringify({...fields,legalName:'[open]'}),true],[id,'bad',0,write[3],true]])assert.throws(()=>assertInternalProductionQuery('legal',OPERATOR_PROFILE_SQL.append,v,'durable-v2'));
 let calls=0;
 const begin=async f=>f({unsafe:async(s)=>{if(s.includes('current_user'))return [{current_role:'bito_portal_v2_legal',login_role:'bito_portal_v2_legal',db:'postgres'}];if(s===OPERATOR_PROFILE_SQL.append){calls++;throw Error('uncertain');}return []}});
 await assert.rejects(runInternalProductionCommand({kind:'legal',statement:OPERATOR_PROFILE_SQL.append,values:write,slot:'durable-v2',begin}));
 assert.equal(calls,1);
});
