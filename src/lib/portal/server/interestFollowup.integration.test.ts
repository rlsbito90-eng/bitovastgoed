// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakInterestFollowupClient} from '../interestFollowup';
const enabled=process.env.BITO_PORTAL_GENERATION_CI==='1';
const origin='https://crm.example.invalid',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
const admin='00000000-0000-4000-8000-000000000001',objectId='20000000-0000-4000-8000-000000000161';
describe.skipIf(!enabled)('internal interest followup',()=>{
 it('shows the actual receipt and task only to verified staff with the correct scope',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createInternalPublicationDb}=await import('../../../../portal-server/internal-publication-db.mjs');
  const db=createInternalPublicationDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_internal_publication',password:'fixture_internal_publication_only',ciFixture:true});
  const handler=maakInternalPublicationHttp({origin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='external'?externalIssuer:internalIssuer,subject:token==='nonstaff'?'00000000-0000-4000-8000-000000000003':admin,emailVerified:true}),execute:db.execute,followup:db.followup});
  const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
  const cmd={actie:'interesse_historie' as const,objectId,relatieId:null,cursor:null};
  const client=maakInterestFollowupClient(async()=>'admin',send);
  try{
   await expect(maakInterestFollowupClient(async()=>'external',send)(cmd)).rejects.toThrow();
   await expect(maakInterestFollowupClient(async()=>'nonstaff',send)(cmd)).rejects.toThrow();
   const page=await client(cmd);expect(page.items).toHaveLength(1);const row=page.items[0];expect(row.taakId).toBeTruthy();expect(row.taakStatus).toBe('open');
   expect((await client({...cmd,relatieId:row.relatieId})).items).toEqual(page.items);
   expect((await client({...cmd,relatieId:'00000000-0000-4000-8000-000000000099'})).items).toEqual([]);
   await expect(client({actie:'interesse_toewijzen',objectId,relatieId:'00000000-0000-4000-8000-000000000099',eventId:row.eventId})).rejects.toThrow();
  }finally{await db.close();}
 },30000);
});
