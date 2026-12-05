// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakAgreementHistoryClient} from '../agreementHistory';
const enabled=process.env.BITO_PORTAL_GENERATION_CI==='1';
const origin='https://crm.example.invalid',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
const admin='00000000-0000-4000-8000-000000000001',nonstaff='00000000-0000-4000-8000-000000000003';
const object='20000000-0000-4000-8000-000000000161',other='20000000-0000-4000-8000-000000000101';
describe.skipIf(!enabled)('internal digital agreement history',()=>{
 it('reads actual accepted conditions only in the correct object and relation scope',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createInternalPublicationDb}=await import('../../../../portal-server/internal-publication-db.mjs');
  const db=createInternalPublicationDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_internal_publication',password:'fixture_internal_publication_only',ciFixture:true});
  const handler=maakInternalPublicationHttp({origin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='external'?externalIssuer:internalIssuer,subject:token==='nonstaff'?nonstaff:admin,emailVerified:true}),execute:db.execute,history:db.history});
  const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
  const client=maakAgreementHistoryClient(async()=>'admin',send);
  try{
   await expect(maakAgreementHistoryClient(async()=>'external',send).history(object,null,null)).rejects.toThrow();
   await expect(maakAgreementHistoryClient(async()=>'nonstaff',send).history(object,null,null)).rejects.toThrow();
   const h=await client.history(object,null,null);expect(h.items).toHaveLength(2);
   const nda=h.items.find(i=>i.kind==='nda')!;expect(nda.partij).toBeTruthy();expect(nda.actueleVersie).toBe(true);
   expect((await client.history(object,nda.relatieId,null)).items).toHaveLength(2);
   const proof=await client.proof(object,nda.relatieId,nda.bewijs);expect(proof.item.tekst).toBe('NDA fixture');expect(proof.item.hash).toBe(nda.hash);
   await expect(client.proof(other,null,nda.bewijs)).rejects.toThrow();
   await expect(client.proof(object,'00000000-0000-4000-8000-000000000099',nda.bewijs)).rejects.toThrow();
   expect((await client.history(other,null,null)).items).toEqual([]);
  }finally{await db.close();}
 },30000);
});
