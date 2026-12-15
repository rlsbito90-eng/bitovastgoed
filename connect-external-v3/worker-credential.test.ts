import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateWorkerCredential} from './worker-credential.ts';
const p='BITO_CONNECT_DOCUMENT_WORKER_',commit='a'.repeat(40);
const common=Object.fromEntries(['ENABLED','CRM_REF','EXTERNAL_REF','POOLER_HOST','EXPECTED_COMMIT','CRM_CA'].map(k=>[p+k,k==='ENABLED'?'true':k==='EXPECTED_COMMIT'?commit:'example']));
const scan={...common,[p+'SCAN_PASSWORD']:'not-a-real-password'};
const transfer={...common,...Object.fromEntries(['TRANSFER_PASSWORD','STORAGE_SUBJECT','STORAGE_PUBLISHABLE_KEY','STORAGE_EMAIL','STORAGE_PASSWORD'].map(k=>[p+k,'example']))};
test('each lane accepts only its exact config and pins the built commit',()=>{
 for(const [lane,config] of [['scan',scan],['transfer',transfer]]){
  const value=validateWorkerCredential(lane,config,commit);
  assert.equal(value[p+'COMMIT'],commit);assert.ok(Object.isFrozen(value));
 }
});
test('cross-lane secrets, unknown properties, injected commit, missing values and disabled settings denied',()=>{
 for(const config of [{...scan,[p+'TRANSFER_PASSWORD']:'x'},{...scan,[p+'STORAGE_PASSWORD']:'x'},{...scan,[p+'COMMIT']:commit},{...scan,[p+'SCAN_PASSWORD']:null},{...scan,[p+'ENABLED']:'false'},{...scan,[p+'EXPECTED_COMMIT']:'b'.repeat(40)},transfer]){
  assert.throws(()=>validateWorkerCredential('scan',config,commit));
 }
 assert.throws(()=>validateWorkerCredential('transfer',scan,commit));
 assert.throws(()=>validateWorkerCredential('scan',scan,'bad'));
});
