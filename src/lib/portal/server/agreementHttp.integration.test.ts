// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakAgreementHttp} from './agreementHttp';
import {maakAgreementClient} from '../../../../portal/agreementContract';
const enabled=process.env.BITO_PORTAL_GENERATION_CI==='1';
const origin='https://connect.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
describe.skipIf(!enabled)('agreement HTTP and restricted DB',()=>{
 it('discovers locked release, checks exact terms, accepts separately and denies stale/foreign identities',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createAgreementDb}=await import('../../../../portal-server/agreement-db.mjs');
  const db=createAgreementDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_agreement_user',password:'fixture_agreement_only',ciFixture:true});
  const handler=maakAgreementHttp({origin,externalIssuer,internalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='internal'?internalIssuer:externalIssuer,subject:token==='pending'?'http-pending':'http-approved',emailVerified:true}),execute:db.execute});
  const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
  const client=maakAgreementClient(async()=>'approved',send);
  const raw=(token:string,body:unknown)=>handler(new Request(origin+'/api/portal/voorwaarden',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}));
  try{
   expect((await raw('internal',{actie:'afgeschermd',cursor:null})).status).toBe(401);
   expect((await raw('approved',{actie:'afgeschermd',cursor:null,subject:'http-pending'})).status).toBe(400);
   expect((await maakAgreementClient(async()=>'pending',send).locked(null)).items).toEqual([]);
   const page=await client.locked(null);expect(page.items).toHaveLength(1);const {id,revision}=page.items[0];expect(revision).toBe(7);expect(JSON.stringify(page)).not.toContain('PRIVATE CANARY');
   expect((await client.terms(id,revision,'fee')).voorwaarden).toBeNull();
   await expect(client.interest!(id,revision)).rejects.toThrow();
   const nda=await client.terms(id,revision,'nda');expect(nda.voorwaarden?.tekst).toBe('NDA fixture');expect(nda.voorwaarden?.partij).toBeTruthy();
   expect((await raw('approved',{actie:'bevestigen',id,revision,kind:'nda',hash:nda.voorwaarden!.hash,bevoegd:true,akkoord:false})).status).toBe(400);
   expect((await raw('approved',{actie:'bevestigen',id,revision,kind:'nda',hash:'0'.repeat(64),bevoegd:true,akkoord:true})).status).toBe(409);
   const receipt=await client.accept(nda);expect(await client.accept(nda)).toEqual(receipt);expect((await client.locked(null)).items).toEqual([]);
   expect((await client.interestStatus!(id,revision)).bewijs).toBeNull();
   const interest=await client.interest!(id,revision);expect(interest.bewijs).toBeTruthy();expect(await client.interest!(id,revision)).toEqual(interest);expect(await client.interestStatus!(id,revision)).toEqual(interest);
   await expect(maakAgreementClient(async()=>'pending',send).interest!(id,revision)).rejects.toThrow();
   await expect(client.interest!(id,revision-1)).rejects.toThrow();
   const fee=await client.terms(id,revision,'fee');expect(fee.voorwaarden?.tekst).toBe('Fee fixture');expect((await client.accept(fee)).bewijs).not.toBe(receipt.bewijs);
   expect((await client.terms(id,revision-1,'nda')).voorwaarden).toBeNull();
   expect((await raw('pending',{actie:'bevestigen',id,revision,kind:'nda',hash:nda.voorwaarden!.hash,bevoegd:true,akkoord:true})).status).toBe(409);
  }finally{await db.close();}
 },30000);
});
