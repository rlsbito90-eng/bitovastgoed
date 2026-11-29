// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakAgreementHttp} from './agreementHttp';
import {maakAgreementClient} from '../../../../portal/agreementContract';
const enabled=process.env.BITO_PORTAL_GENERATION_CI==='1';
const origin='https://connect.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
describe.skipIf(!enabled)('bid HTTP and restricted DB',()=>{
 it('checks access and current fee before registering a central bid exactly once',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createAgreementDb}=await import('../../../../portal-server/agreement-db.mjs');
  const db=createAgreementDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_agreement_user',password:'fixture_agreement_only',ciFixture:true});
  const handler=maakAgreementHttp({origin,externalIssuer,internalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='internal'?internalIssuer:externalIssuer,subject:token==='pending'?'http-pending':'http-approved',emailVerified:true}),execute:db.execute});
  const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
  const client=maakAgreementClient(async()=>'approved',send);
  const raw=(token:string,body:unknown)=>handler(new Request(origin+'/api/portal/voorwaarden',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}));
  try{
   const page=await client.locked(null);expect(page.items).toHaveLength(1);const {id,revision}=page.items[0];
   const day=new Date();day.setUTCDate(day.getUTCDate()+14);
   const bod={bedrag:425000,karakter:'formeel' as const,kosten:'kk' as const,financiering:'ja' as const,dd:'geen' as const,geldigTot:day.toISOString().slice(0,10),levering:null,voorwaarden:'Positieve bezichtiging'};
   const requestId='70000000-0000-4000-8000-000000000001';
   await expect(client.bid!(id,revision,requestId,bod)).rejects.toThrow();
   await client.accept(await client.terms(id,revision,'nda'));
   expect((await client.bidStatus!(id,revision)).status).toBe('fee_verplicht');
   expect((await client.bid!(id,revision,requestId,bod)).bewijs).toBeNull();
   await client.accept(await client.terms(id,revision,'fee'));
   expect((await client.bidStatus!(id,revision)).status).toBe('toegestaan');
   const r=await client.bid!(id,revision,requestId,bod);expect(r.bewijs).toBeTruthy();expect(r.bod).toEqual(bod);
   expect(await client.bid!(id,revision,requestId,bod)).toEqual(r);
   await expect(client.bid!(id,revision,requestId,{...bod,bedrag:430000})).rejects.toThrow();
   await expect(client.bid!(id,revision-1,requestId,bod)).rejects.toThrow();
   await expect(maakAgreementClient(async()=>'pending',send).bid!(id,revision,requestId,bod)).rejects.toThrow();
   const cmd={actie:'bod',id,revision,requestId,bod,bevestigd:true};
   expect((await raw('approved',{...cmd,bod:{...bod,bedrag:-1}})).status).toBe(400);
   expect((await raw('approved',{...cmd,bevestigd:false})).status).toBe(400);
   expect((await raw('approved',{...cmd,relatieId:id})).status).toBe(400);
   expect((await raw('approved',{...cmd,requestId:'70000000-0000-4000-8000-000000000002',bod:{...bod,geldigTot:'2000-01-01'}})).status).toBe(409);
   const second=await client.bid!(id,revision,'70000000-0000-4000-8000-000000000003',{...bod,bedrag:430000});
   expect(second.bewijs).not.toBe(r.bewijs);
    }finally{await db.close();}
 },30000);
});
