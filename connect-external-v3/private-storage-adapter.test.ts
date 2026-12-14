// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {createPrivateStorageAdapter} from './private-storage-adapter';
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
