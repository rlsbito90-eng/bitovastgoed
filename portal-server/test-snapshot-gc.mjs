import test from 'node:test';
import assert from 'node:assert/strict';
import {planSnapshotGc,createCiSnapshotGc,MIN_ORPHAN_AGE_MS} from './snapshot-gc.mjs';
const bucket='bito-connect-ci-gc',objectId='00000000-0000-4000-8000-000000000001',nowMs=Date.parse('2026-02-01T00:00:00Z');
const key=n=>'snapshots/'+objectId+'/00000000-0000-4000-8000-00000000000'+n+'/'+('a'.repeat(64));
const item=(n,age=MIN_ORPHAN_AGE_MS,protectedFlag=false)=>({key:key(n),createdAt:new Date(nowMs-age).toISOString(),protected:protectedFlag});
test('dry-run never selects recent or protected snapshots',()=>{
 assert.deepEqual(planSnapshotGc({bucket,inventory:[item(2),item(3,MIN_ORPHAN_AGE_MS-1),item(4,2*MIN_ORPHAN_AGE_MS,true)],nowMs}).map(x=>x.key),[key(2)]);
});
test('mixed, duplicate or untrusted inventory fails closed',()=>{
 for(const inventory of [[{...item(2),key:objectId+'/documenten/original.pdf'}],[item(2),item(2)],[{...item(2),createdAt:'invalid'}],[item(2,-1)],[{...item(2),protected:undefined}]])assert.throws(()=>planSnapshotGc({bucket,inventory,nowMs}));
 assert.throws(()=>planSnapshotGc({bucket:'crm-documents',inventory:[],nowMs}));
 assert.throws(()=>planSnapshotGc({bucket,inventory:[],nowMs,minAgeMs:1}));
});
test('CI executor defaults to dry run and never removes without committed claim',async()=>{
 const calls=[];
 const storage={from(b){assert.equal(b,bucket);return {async remove(keys){calls.push(['remove',keys]);return {data:[{name:keys[0]}],error:null};}};}};
 const gc=createCiSnapshotGc({storage,bucket,claim:async x=>{calls.push(['claim',x.key]);return x.key===key(2);},complete:async x=>calls.push(['complete',x.key])});
 const inventory=[item(2),item(3),item(4,2*MIN_ORPHAN_AGE_MS,true)];
 assert.equal((await gc({inventory,nowMs})).mode,'dry-run');assert.deepEqual(calls,[]);
 const result=await gc({inventory,nowMs,execute:true});
 assert.deepEqual(result.deleted,[key(2)]);assert.deepEqual(result.skipped,[key(3)]);
 assert.deepEqual(calls,[['claim',key(2)],['remove',[key(2)]],['complete',key(2)],['claim',key(3)]]);
});
test('failed removal never completes or releases a committed fence',async()=>{
 const calls=[];
 const gc=createCiSnapshotGc({bucket,storage:{from(){return {async remove(){calls.push('remove');return {error:{message:'failure'}};}};}},claim:async()=>{calls.push('claim');return true;},complete:async()=>calls.push('complete')});
 await assert.rejects(gc({inventory:[item(2)],nowMs,execute:true}),/fence retained/);
 assert.deepEqual(calls,['claim','remove']);
});
