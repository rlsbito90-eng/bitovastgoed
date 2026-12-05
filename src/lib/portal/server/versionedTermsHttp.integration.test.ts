// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakVersionedTermsHttp} from './versionedTermsHttp';
import {maakOwnReceiptClient} from '../../../../portal/receiptContract';
import {maakVersionedTermsClient} from '../../../../portal/versionedTermsContract';
const origin='https://connect.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
describe.skipIf(process.env.BITO_PORTAL_GENERATION_CI!=='1')('versioned terms HTTP and restricted database',()=>{
 it('records exact platform evidence once, rejects pending identity and stale hash',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createVersionedTermsFixtureDb}=await import('../../../../portal-server/versioned-terms-db.mjs');
  const db=createVersionedTermsFixtureDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_terms_worker',password:'fixture_terms_only'});
  const {createReceiptFixtureDb}=await import('../../../../portal-server/receipt-db.mjs');
  const internalDb=createReceiptFixtureDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_receipt_internal_worker',password:'fixture_receipts_only'});
  const handler=maakVersionedTermsHttp({origin,externalIssuer,internalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='internal'?internalIssuer:externalIssuer,subject:token==='pending'?'http-pending':'http-approved',emailVerified:true}),platform:db.platform,object:db.object,receipts:db.receipts});
  const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
  const client=maakVersionedTermsClient(async()=>'approved',send);
  try{
   const terms=await client.platform({actie:'lezen'});
   expect(terms.status).toBe('akkoord_verplicht');expect(terms.tekst).toBe('Synthetic HTTP platform terms');
   expect(terms.nummer).toBe(1);
   const preview=await send('/api/portal/akkoorden/platform-pdf',{method:'POST',headers:{Authorization:'Bearer approved','Content-Type':'application/json'},body:JSON.stringify({versie:terms.versie,hash:terms.hash})});expect(preview.status).toBe(200);expect(Buffer.from(await preview.arrayBuffer()).subarray(0,5).toString()).toBe('%PDF-');
   const stalePreview=await send('/api/portal/akkoorden/platform-pdf',{method:'POST',headers:{Authorization:'Bearer approved','Content-Type':'application/json'},body:JSON.stringify({versie:terms.versie,hash:'0'.repeat(64)})});expect(stalePreview.status).toBe(409);
   const cmd={actie:'bevestigen' as const,versie:terms.versie,hash:terms.hash,bevoegd:true as const,akkoord:true as const};
   await expect(client.platform({...cmd,hash:'0'.repeat(64)})).rejects.toThrow();
   await expect(maakVersionedTermsClient(async()=>'pending',send).platform(cmd)).rejects.toThrow();
   await expect(maakVersionedTermsClient(async()=>'internal',send).platform(cmd)).rejects.toThrow();
   const proof=await client.platform(cmd);expect(proof.status).toBe('geaccepteerd');expect(proof.bewijs).toBeTruthy();
   expect(await client.platform(cmd)).toEqual(proof);expect(await client.platform({actie:'lezen'})).toEqual(proof);
   const history=maakOwnReceiptClient(async()=>'approved',send);const page=await history(null);expect(page.items).toHaveLength(1);expect(page.items[0].bewijs).toBe(proof.bewijs);expect(page.items[0].partij).toBeTruthy();expect(page.items[0].contact).toBeTruthy();
   await expect(maakOwnReceiptClient(async()=>'pending',send)(null)).rejects.toThrow();
   const raw=(token:string,bewijs:string)=>send('/api/portal/akkoorden/bewijs-pdf',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({bewijs})});
   const pdf=await raw('approved',proof.bewijs!);expect(pdf.status).toBe(200);expect(pdf.headers.get('Cache-Control')).toBe('private, no-store');expect(Buffer.from(await pdf.arrayBuffer()).subarray(0,5).toString()).toBe('%PDF-');
   const relationId='00000000-0000-4000-8000-000000000010'; // http-fixture.sql
   const crmOrigin='https://crm.example.invalid';
   const crm=maakInternalPublicationHttp({origin:crmOrigin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:internalIssuer,subject:token==='employee'?'00000000-0000-4000-8000-000000000002':'00000000-0000-4000-8000-000000000001',emailVerified:true}),execute:async()=>{throw Error('unexpected route');},receipts:internalDb.receipts});
   const crmRaw=(path:string,token:string,body:unknown)=>crm(new Request(crmOrigin+path,{method:'POST',headers:{Origin:crmOrigin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}));
   const internalPage=await crmRaw('/api/internal/connect/relatieakkoorden','admin',{relatieId:relationId,cursor:null});expect(internalPage.status).toBe(200);expect((await internalPage.json()).items[0].bewijs).toBe(proof.bewijs);
   const internalPdf=await crmRaw('/api/internal/connect/relatieakkoord-pdf','admin',{relatieId:relationId,bewijs:proof.bewijs});expect(internalPdf.status).toBe(200);
   expect((await crmRaw('/api/internal/connect/relatieakkoord-pdf','employee',{relatieId:relationId,bewijs:proof.bewijs})).status).toBe(403);
   expect((await raw('pending',proof.bewijs!)).status).toBe(404);expect((await raw('approved','20000000-0000-4000-8000-000000000999')).status).toBe(404);
   await expect(client.object({actie:'lezen',id:'20000000-0000-4000-8000-000000000999',revision:1,soort:'buyer_fee'})).rejects.toThrow();
  }finally{await db.close();await internalDb.close();}
 },30000);
});
