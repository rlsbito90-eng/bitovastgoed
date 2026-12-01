import {describe,it,expect} from 'vitest';
import {dossierMediaOpties,valideerMediaSelectie} from './mediaSelectie';
import type {ObjectFoto,ObjectDocument} from '@/data/mock-data';
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002',c='00000000-0000-4000-8000-000000000003';
const photo: ObjectFoto={id:a,objectId:'object',storagePath:'private/path',bijschrift:'Gevel',isHoofdfoto:true,volgorde:1};
const doc={id:b,objectId:'object',documenttype:'anders',bestandsnaam:'Tekening.pdf',storagePath:'private/document',mimeType:'application/pdf',vertrouwelijk:false,createdAt:'2026-11-29'} as ObjectDocument;
describe('internal dossier selection',()=>{
 it('scopes source catalogue to object, excludes confidential documents and storage paths',()=>{
  const options=dossierMediaOpties('object',[photo,{...photo,id:c,objectId:'other'}],[doc,{...doc,id:c,vertrouwelijk:true},{...doc,id:c,documenttype:'informatiememorandum'},{...doc,id:c,bestandsnaam:'Bito-IM-dossier.pdf'}]);
  expect(options.map(o=>o.bronId)).toEqual([a,b]);expect(JSON.stringify(options)).not.toContain('private/');
 });
 it('rejects unknown sources, duplicate items and more than one cover',()=>{
  const opts=dossierMediaOpties('object',[photo,{...photo,id:c}],[doc]);
  const item={bron:'foto',bronId:a,type:'foto',titel:'Gevel',hoofdfoto:true};
  expect(valideerMediaSelectie([item],opts)).toEqual([item]);
  expect(()=>valideerMediaSelectie([item,item],opts)).toThrow();
  expect(()=>valideerMediaSelectie([item,{...item,bronId:c}],opts)).toThrow();
  expect(()=>valideerMediaSelectie([{...item,bronId:b}],opts)).toThrow();
  const plan={bron:'document',bronId:b,type:'plattegrond',titel:'Begane grond',hoofdfoto:false};
  expect(()=>valideerMediaSelectie([plan],opts)).toThrow();
  const classified=dossierMediaOpties('object',[photo],[{...doc,documenttype:'plattegrond'}]);
  expect(classified.find(o=>o.bronId===b)?.type).toBe('plattegrond');
  expect(valideerMediaSelectie([plan],classified)).toEqual([plan]);
  expect(()=>valideerMediaSelectie([{...plan,type:'document'}],classified)).toThrow();
 });
});
