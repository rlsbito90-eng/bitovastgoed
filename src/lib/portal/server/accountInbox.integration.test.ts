// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakAccountInboxService} from './accountInboxService';
import {maakAccountInboxClient} from '../accountInboxClient';
const origin='https://crm.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
const account='20000000-0000-4000-8000-000000000194',other='20000000-0000-4000-8000-000000000195',admin='00000000-0000-4000-8000-000000000001',employee='00000000-0000-4000-8000-000000000002',rel='00000000-0000-4000-8000-000000000010';
describe.skipIf(process.env.BITO_PORTAL_GENERATION_CI!=='1')('account inbox actual HTTP and restricted fixture',()=>{
 it('exposes only scoped admin projections and confirmed status transitions',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createInboxFixtureDb}=await import('../../../../portal-server/account-inbox-db.mjs');
  const db=createInboxFixtureDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_inbox_worker',password:'fixture_inbox_only'});
  const service=maakAccountInboxService({...db,externalIssuer,verifyApplicant:async(issuer,subject)=>({issuer,subject,emailVerified:subject==='synthetic-inbox-http',email:'synthetic-inbox@example.invalid'})});
  const handler=maakInternalPublicationHttp({origin,externalIssuer,internalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='external'?externalIssuer:internalIssuer,subject:token==='employee'?employee:admin,emailVerified:true}),execute:async()=>{throw Error('wrong route');},accountInbox:service});
  const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
  const client=maakAccountInboxClient(async()=>'admin',send);
  const post=(body:unknown)=>send('/api/internal/connect/accounts',{method:'POST',headers:{Authorization:'Bearer admin','Content-Type':'application/json'},body:JSON.stringify(body)});
  try{
   for(const token of ['employee','external'])await expect(maakAccountInboxClient(async()=>token,send).read(null)).rejects.toThrow();
   const page=await client.read('20000000-0000-4000-8000-000000000193');const row=page.items.find(x=>x.id===account),unverified=page.items.find(x=>x.id===other);
   expect(row?.emailGeverifieerd).toBe(true);expect(row?.contactOpties).toEqual([{relatieId:rel,contactpersoonId:rel,label:'synthetic — synthetic'}]);expect(row).not.toHaveProperty('issuer');expect(row).not.toHaveProperty('subject');
   expect(unverified?.email).toBe('');expect(unverified?.contactOpties).toEqual([]);
   expect((await post({actie:'status',accountId:account,expectedRevision:0,statusActie:'goedkeuren'})).status).toBe(400);
   const rejected=await client.transition(account,0,'afwijzen');expect(rejected.status).toBe('afgewezen');expect(rejected.revision).toBe(1);
   await expect(client.transition(account,0,'intrekken')).rejects.toThrow();
   const reopened=await client.transition(account,1,'herbeoordelen');expect(reopened.status).toBe('in_beoordeling');
  }finally{await db.close();}
 },30000);
});
