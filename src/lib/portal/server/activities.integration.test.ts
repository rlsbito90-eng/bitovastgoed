// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakAgreementHttp} from './agreementHttp';
import {maakAgreementClient} from '../../../../portal/agreementContract';
const enabled=process.env.BITO_PORTAL_GENERATION_CI==='1';
const origin='https://connect.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
describe.skipIf(!enabled)('own activities HTTP and restricted DB',()=>{
 it('returns only own original receipts and rejects unauthorized callers',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createAgreementDb}=await import('../../../../portal-server/agreement-db.mjs');
  const db=createAgreementDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_agreement_user',password:'fixture_agreement_only',ciFixture:true});
  const handler=maakAgreementHttp({origin,externalIssuer,internalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='internal'?internalIssuer:externalIssuer,subject:token==='pending'?'http-pending':'http-approved',emailVerified:true}),execute:db.execute});
  const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
  const client=maakAgreementClient(async()=>'approved',send);
  const raw=(token:string,body:unknown)=>handler(new Request(origin+'/api/portal/voorwaarden',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}));
  try{
   const all=await client.activities!(null,null);expect(all.items).toHaveLength(4);
   expect(all.items.filter(i=>i.type==='bod').map(i=>i.bod?.bedrag).sort()).toEqual([425000,430000]);
   expect(all.items.every(i=>i.status==='ontvangen'&&i.titel&&i.publicatieId)).toBe(true);
   const views=await client.activities!(null,'bezichtiging');expect(views.items).toHaveLength(1);expect(views.items[0].momenten).toHaveLength(3);
   expect((await client.activities!(null,'interesse')).items).toHaveLength(1);
   expect(JSON.stringify(all)).not.toMatch(/candidateId|relatieId|taakId|accountId|uitkomst|deal_id|bid_id/);
   expect((await raw('approved',{actie:'activiteiten',cursor:null,type:null,accountId:'foreign'})).status).toBe(400);
   await expect(maakAgreementClient(async()=>'pending',send).activities!(null,null)).rejects.toThrow();
   await expect(maakAgreementClient(async()=>'internal',send).activities!(null,null)).rejects.toThrow();
   await expect(client.activities!('00000000-0000-4000-8000-000000000099',null)).rejects.toThrow();
    }finally{await db.close();}
 },30000);
});
