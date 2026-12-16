// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {createPrivateStorageAdapter,bindPrivateStorageToTransfer} from './private-storage-adapter';
import {createHash} from 'node:crypto';
const path='11111111-1111-4111-8111-111111111111/documenten/connect_22222222-2222-4222-8222-222222222222.pdf';
const bytes=new Uint8Array(20).fill(42);
function mock(error:null|{statusCode:string}=null,downloaded=bytes){
 const upload=vi.fn(async()=>({error}));
 const download=vi.fn(async()=>({data:new Blob([Uint8Array.from(downloaded)]),error:null}));
 const from=vi.fn(()=>({upload,download}));
 return {adapter:createPrivateStorageAdapter({from}),from,upload,download};
}
describe('private storage adapter',()=>{
 it('uses only private bucket, exact path and insert-only upload',async()=>{
  const {adapter,from,upload}=mock();
  await adapter.putIfAbsent(path,bytes,'application/pdf');
  expect(from).toHaveBeenCalledWith('bito-objecten');
  expect(upload).toHaveBeenCalledWith(path,bytes,{upsert:false,contentType:'application/pdf',cacheControl:'0'});
 });
 it('rejects invalid destinations, traversal, extension and size before upload',async()=>{
  const {adapter,upload,download}=mock();
  for(const p of ['../'+path,path+'\n',path+'?x=1',path.replace('/documenten/','/fotos/'),path.replace('.pdf','.exe')]){
   await expect(adapter.putIfAbsent(p,bytes,'application/pdf')).rejects.toThrow();
   await expect(adapter.read(p)).rejects.toThrow();
  }
  await expect(adapter.putIfAbsent(path,bytes,'image/png')).rejects.toThrow();
  await expect(adapter.putIfAbsent(path,new Uint8Array(3*1024*1024+1),'application/pdf')).rejects.toThrow();
  expect(upload).not.toHaveBeenCalled();expect(download).not.toHaveBeenCalled();
 });
 it('permits duplicate retry only for identical bytes',async()=>{
  const same=mock({statusCode:'409'});
  await expect(same.adapter.putIfAbsent(path,bytes,'application/pdf')).resolves.toBeUndefined();
  expect(same.download).toHaveBeenCalledWith(path);
  const different=mock({statusCode:'409'},new Uint8Array(20).fill(43));
  await expect(different.adapter.putIfAbsent(path,bytes,'application/pdf')).rejects.toThrow('conflict');
  expect(different.upload).toHaveBeenCalledTimes(1);
 });
 it('does not retry unauthorized uploads or oversized downloads',async()=>{
  const denied=mock({statusCode:'403'});
  await expect(denied.adapter.putIfAbsent(path,bytes,'application/pdf')).rejects.toThrow();
  expect(denied.download).not.toHaveBeenCalled();
  const oversized=mock(null,new Uint8Array(3*1024*1024+1));
  await expect(oversized.adapter.read(path)).rejects.toThrow();
 });
});

describe('immutable per-file transfer scope',()=>{
 const digest=createHash('sha256').update(bytes).digest('hex');
 const scope={path,digest,mime:'application/pdf',size:bytes.length};
 const other=path.replace('22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333');
 it('accepts only exact authorized path, MIME, length and digest',async()=>{
  const putIfAbsent=vi.fn(async()=>{}),read=vi.fn(async()=>bytes);
  const bound=bindPrivateStorageToTransfer({putIfAbsent,read},scope);
  await bound.putIfAbsent(path,bytes,'application/pdf');
  expect(await bound.read(path)).toEqual(bytes);
  expect(putIfAbsent).toHaveBeenCalledTimes(1);expect(read).toHaveBeenCalledTimes(1);
  await expect(bound.putIfAbsent(other,bytes,'application/pdf')).rejects.toThrow();
  await expect(bound.read(other)).rejects.toThrow();
  await expect(bound.putIfAbsent(path,bytes,'image/png')).rejects.toThrow();
  await expect(bound.putIfAbsent(path,new Uint8Array(20).fill(43),'application/pdf')).rejects.toThrow();
  await expect(bound.putIfAbsent(path,new Uint8Array(21).fill(42),'application/pdf')).rejects.toThrow();
  expect(putIfAbsent).toHaveBeenCalledTimes(1);expect(read).toHaveBeenCalledTimes(1);
 });
 it('rejects tampered readback and invalid authorization scope',async()=>{
  const storage={putIfAbsent:vi.fn(async()=>{}),read:vi.fn(async()=>new Uint8Array(20).fill(43))};
  await expect(bindPrivateStorageToTransfer(storage,scope).read(path)).rejects.toThrow('integrity');
  for(const s of [{...scope,digest:'wrong'},{...scope,mime:'image/png'},{...scope,size:1},{...scope,path:'../'+path}])
   expect(()=>bindPrivateStorageToTransfer(storage,s)).toThrow();
 });
 it('does not follow mutations of the caller-provided scope',async()=>{
  const mutable={...scope};
  const storage={putIfAbsent:vi.fn(async()=>{}),read:vi.fn(async()=>bytes)};
  const bound=bindPrivateStorageToTransfer(storage,mutable);
  mutable.path=other;
  await expect(bound.read(other)).rejects.toThrow();
  expect(await bound.read(path)).toEqual(bytes);
 });
});

import {assertStagingWorkerProof,assertStagingStorageRequest,createV3StagingStorage} from './staging-storage-transport';
describe('staging Storage gateway boundary',()=>{
 const origin='https://omdxaxicsolspjzbsjfb.supabase.co',subject='11111111-1111-4111-8111-111111111111',sessionId='22222222-2222-4222-8222-222222222222';
 const now=Date.UTC(2026,11,15,12),claims={iss:origin+'/auth/v1',aud:'authenticated',role:'authenticated',is_anonymous:false,sub:subject,session_id:sessionId,exp:now/1000+60};
 const user={id:subject,email_confirmed_at:new Date(now-1000).toISOString(),is_anonymous:false};
 it('accepts verified matching worker identity, rejects untrusted identity and stale claims',()=>{
  expect(assertStagingWorkerProof(claims,user,subject,sessionId,now)).toBe(claims.exp);
  for(const c of [{...claims,iss:'https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1'},{...claims,role:'service_role'},{...claims,sub:sessionId},{...claims,session_id:subject},{...claims,exp:now/1000},{...claims,nbf:now/1000+60},{...claims,is_anonymous:true}])
   expect(()=>assertStagingWorkerProof(c,user,subject,sessionId,now)).toThrow();
  for(const u of [{...user,id:sessionId},{...user,deleted_at:new Date(now).toISOString()},{...user,banned_until:new Date(now+10000).toISOString()},{...user,email_confirmed_at:null}])
   expect(()=>assertStagingWorkerProof(claims,u,subject,sessionId,now)).toThrow();
 });
 it('allows only exact staging upload and readback endpoints, not listing, signing or deleting',()=>{
  const base=origin+'/storage/v1/object/bito-objecten/'+path;
  expect(()=>assertStagingStorageRequest(base,'POST',path)).not.toThrow();
  expect(()=>assertStagingStorageRequest(base,'GET',path)).not.toThrow();
  expect(()=>assertStagingStorageRequest(origin+'/storage/v1/object/authenticated/bito-objecten/'+path,'GET',path)).not.toThrow();
  for(const [url,method] of [[base,'PUT'],[base,'DELETE'],[base+'?download=true','GET'],[base.replace(origin,'https://qjidjzhqftohhfuqlsbj.supabase.co'),'GET'],[base.replace('22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333'),'GET'],[origin+'/storage/v1/object/list/bito-objecten','POST'],[origin+'/storage/v1/object/sign/bito-objecten/'+path,'POST'],[origin+'/storage/v1/object/public/bito-objecten/'+path,'GET']])
   expect(()=>assertStagingStorageRequest(url,method,path)).toThrow();
 });
 it('rejects production and privileged keys before any provider call',async()=>{
  const config={projectRef:'omdxaxicsolspjzbsjfb',publishableKey:'sb_publishable_synthetic',token:'a.b.c',subject,sessionId,scope:{path,digest:'a'.repeat(64),mime:'application/pdf',size:20}};
  await expect(createV3StagingStorage({...config,projectRef:'qjidjzhqftohhfuqlsbj'})).rejects.toThrow();
  await expect(createV3StagingStorage({...config,publishableKey:'sb_secret_synthetic'})).rejects.toThrow();
  await expect(createV3StagingStorage({...config,scope:{...config.scope,path:'../'+path}})).rejects.toThrow();
 });
});

import {makeStagingStorageLease,STAGING_LEASE_SQL} from './staging-storage-lease';
describe('staging storage lease lifecycle',()=>{
 const fileId='22222222-2222-4222-8222-222222222222',subject='11111111-1111-4111-8111-111111111111',sessionId='33333333-3333-4333-8333-333333333333';
 const scope={fileId,path,digest:'a'.repeat(64),mime:'application/pdf',size:20};
 function fixture(){
  const storage={putIfAbsent:vi.fn(async()=>{}),read:vi.fn(async()=>new Uint8Array(20))};
  const query=vi.fn(async(_sql:string,_values:readonly unknown[])=>({rows:[{allowed:true}]}));
  const make=vi.fn(async()=>storage);
  const identity=vi.fn(async()=>({subject,sessionId,token:'a.b.c'}));
  const acquire=makeStagingStorageLease({projectRef:'omdxaxicsolspjzbsjfb',publishableKey:'sb_publishable_synthetic',db:{query},identity},make);
  return {storage,query,make,identity,acquire};
 }
 it('issues a verified exact-file lease, rejects concurrent acquisition and revokes once',async()=>{
  const f=fixture(),lease=await f.acquire(scope);
  expect(f.query).toHaveBeenCalledWith(STAGING_LEASE_SQL.issue,[fileId,sessionId]);
  expect(f.make.mock.invocationCallOrder[0]).toBeLessThan(f.query.mock.invocationCallOrder[0]);
  await expect(f.acquire(scope)).rejects.toThrow();
  await lease.storage.read(path);
  await Promise.all([lease.close(),lease.close()]);
  expect(f.query).toHaveBeenCalledTimes(2);
  expect(f.query).toHaveBeenLastCalledWith(STAGING_LEASE_SQL.revoke,[fileId,sessionId]);
  await expect(lease.storage.read(path)).rejects.toThrow();
  const next=await f.acquire(scope);await next.close();
 });
 it('fails closed on denied or ambiguous issuance and never exposes storage',async()=>{
  const f=fixture();
  f.query.mockResolvedValueOnce({rows:[{allowed:false}]});
  await expect(f.acquire(scope)).rejects.toThrow();
  f.query.mockRejectedValueOnce(Error('network error'));
  await expect(f.acquire(scope)).rejects.toThrow();
  expect(f.storage.read).not.toHaveBeenCalled();
  expect(f.storage.putIfAbsent).not.toHaveBeenCalled();
  expect(f.query).toHaveBeenCalledTimes(2);
 });
 it('does not request a lease when identity verification fails',async()=>{
  const f=fixture();f.make.mockRejectedValueOnce(Error('invalid identity'));
  await expect(f.acquire(scope)).rejects.toThrow();
  expect(f.query).not.toHaveBeenCalled();
 });
 it('closes the local adapter even if revocation fails',async()=>{
  const f=fixture(),lease=await f.acquire(scope);
  f.query.mockRejectedValueOnce(Error('network failure'));
  await expect(lease.close()).rejects.toThrow();
  await expect(lease.storage.read(path)).rejects.toThrow();
  expect(f.storage.read).not.toHaveBeenCalled();
 });
});
