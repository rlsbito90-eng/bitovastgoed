import test from 'node:test';
import assert from 'node:assert/strict';
import {runMandateSweep} from './mandate-sweep-runner.mjs';

const cursor = '00000000-0000-4000-8000-000000000001';
const page = (processed,nextCursor=null,errors=0) => ({status:'ok',processed,nextCursor,errors});

test('walks all pages and restarts from null every run',async()=>{
 const calls=[];
 const batch=async(after,limit)=>{calls.push([after,limit]);return after===null?page(2,cursor):page(1);};
 for(let i=0;i<2;i++) assert.deepEqual(await runMandateSweep(batch,{batchSize:2}),{status:'complete',reason:null,processed:3,errors:0,batches:2});
 assert.deepEqual(calls,[[null,2],[cursor,2],[null,2],[cursor,2]]);
});
test('does not mark partial or failed sweeps as complete',async()=>{
 assert.equal((await runMandateSweep(async()=>page(1,null,1))).reason,'dossier_errors');
 assert.equal((await runMandateSweep(async()=>{throw new Error('db');})).reason,'database_unavailable');
 assert.equal((await runMandateSweep(async()=>({status:'busy',processed:0,errors:0,nextCursor:null}))).reason,'worker_busy');
 assert.equal((await runMandateSweep(async()=>page(1,cursor),{batchSize:1,maxBatches:1})).reason,'batch_limit');
 assert.equal((await runMandateSweep(async()=>page(1,cursor),{batchSize:1})).reason,'invalid_cursor');
 assert.equal((await runMandateSweep(async()=>page(1,'bad'),{batchSize:1})).reason,'invalid_cursor');
});
