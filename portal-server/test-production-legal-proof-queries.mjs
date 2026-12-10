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
