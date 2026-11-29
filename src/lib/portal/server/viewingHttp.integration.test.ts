// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakAgreementHttp} from './agreementHttp';
import {maakAgreementClient} from '../../../../portal/agreementContract';
const enabled=process.env.BITO_PORTAL_GENERATION_CI==='1';
const origin='https://connect.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
describe.skipIf(!enabled)('viewing request HTTP and restricted DB',()=>{
 it('requires current fee and NDA, records one viewing request without booking',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createAgreementDb}=await import('../../../../portal-server/agreement-db.mjs');
  const db=createAgreementDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_agreement_user',password:'fixture_agreement_only',ciFixture:true});
  const handler=maakAgreementHttp({origin,externalIssuer,internalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='internal'?internalIssuer:externalIssuer,subject:token==='pending'?'http-pending':'http-approved',emailVerified:true}),execute:db.execute});
  const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
  const client=maakAgreementClient(async()=>'approved',send);
  const raw=(token:string,body:unknown)=>handler(new Request(origin+'/api/portal/voorwaarden',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}));
  try{
   const page=await client.locked(null);expect(page.items).toHaveLength(1);const {id,revision}=page.items[0];
   await expect(client.viewing!(id,revision,'Maandag')).rejects.toThrow();
   await client.accept(await client.terms(id,revision,'nda'));
   expect(await client.viewingStatus!(id,revision)).toEqual({ok:true,id,revision,status:'fee_verplicht',bewijs:null});
   expect((await client.viewing!(id,revision,'Maandag')).bewijs).toBeNull();
   await client.accept(await client.terms(id,revision,'fee'));
   expect((await client.viewingStatus!(id,revision)).status).toBe('toegestaan');
   const v=await client.viewing!(id,revision,'Maandagmiddag');expect(v.bewijs).toBeTruthy();
   expect(await client.viewing!(id,revision,'Andere voorkeur')).toEqual(v);
   expect(await client.viewingStatus!(id,revision)).toEqual(v);
   await expect(maakAgreementClient(async()=>'pending',send).viewing!(id,revision,'Maandag')).rejects.toThrow();
   await expect(client.viewing!(id,revision-1,'Maandag')).rejects.toThrow();
   expect((await raw('approved',{actie:'bezichtiging',id,revision,voorkeur:'Maandag',relatieId:id})).status).toBe(400);
    }finally{await db.close();}
 },30000);
});
