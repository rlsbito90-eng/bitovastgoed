import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {bindStorageLeaseProvider,STORAGE_LEASE_SQL} from './production-storage-lease.ts';
const id='de000000-0000-4000-8000-000000000001',sid='de000000-0000-4000-8000-000000000002',sub='de000000-0000-4000-8000-000000000003';
const bytes=Buffer.from('%PDF-1.7 fixture');
const scope=Object.freeze({fileId:id,path:sub+'/documenten/connect_'+id+'.pdf',mime:'application/pdf',size:bytes.length,digest:createHash('sha256').update(bytes).digest('hex')});
function fixture({issue=true,revoke=true}={}){
 let time=1000000;const calls=[];let writes=0;
 const db={async query(sql,values){calls.push([sql,values]);return {rows:[{allowed:sql===STORAGE_LEASE_SQL.issue?issue:revoke}]};},async close(){}};
 const session={subject:sub,sessionId:sid,expiresAt:time+600000,storage:{async putIfAbsent(){writes++;},async read(){return bytes;}},async close(){}};
 return {calls,db,session,now:()=>time,advance:ms=>{time+=ms;},writes:()=>writes};
}
test('exact file lease is issued, bound to path, revoked, and unusable after close',async()=>{
 const f=fixture(),acquire=bindStorageLeaseProvider(f.db,f.session,sub,f.now);
 const lease=await acquire(scope);assert.deepEqual(f.calls,[[STORAGE_LEASE_SQL.issue,[id,sid]]]);
 await assert.rejects(acquire(scope));
 await assert.rejects(lease.storage.putIfAbsent('wrong',bytes,scope.mime));
 await lease.storage.putIfAbsent(scope.path,bytes,scope.mime);assert.equal(f.writes(),1);
 assert.deepEqual(Buffer.from(await lease.storage.read(scope.path)),bytes);
 await lease.close();await lease.close();
 assert.deepEqual(f.calls.at(-1),[STORAGE_LEASE_SQL.revoke,[id,sid]]);
 await assert.rejects(lease.storage.read(scope.path));
});
test('failed issuance attempts cleanup and prevents subsequent access',async()=>{
 const f=fixture({issue:false}),acquire=bindStorageLeaseProvider(f.db,f.session,sub,f.now);
 await assert.rejects(acquire(scope));assert.equal(f.calls.length,2);
 await assert.rejects(acquire(scope));assert.equal(f.calls.length,2);assert.equal(f.writes(),0);
});
test('failed revocation prevents acquiring another lease',async()=>{
 const f=fixture({revoke:false}),acquire=bindStorageLeaseProvider(f.db,f.session,sub,f.now);
 const lease=await acquire(scope);await assert.rejects(lease.close());await assert.rejects(acquire(scope));await assert.rejects(lease.storage.read(scope.path));
});
test('wrong worker subject, near-expired session and mismatched path rejected',async()=>{
 const f=fixture();assert.throws(()=>bindStorageLeaseProvider(f.db,f.session,id,f.now));
 const acquire=bindStorageLeaseProvider(f.db,f.session,sub,f.now);
 await assert.rejects(acquire({...scope,path:sub+'/documenten/connect_'+sid+'.pdf'}));
 f.advance(301000);await assert.rejects(acquire(scope));assert.equal(f.calls.length,0);
});
test('local lease lifetime blocks stale reads before database lease expiry',async()=>{
 const f=fixture(),lease=await bindStorageLeaseProvider(f.db,f.session,sub,f.now)(scope);
 f.advance(240001);await assert.rejects(lease.storage.read(scope.path));await lease.close();
});
