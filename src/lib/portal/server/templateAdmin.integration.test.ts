// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakTemplateClient,maakDocumentAdminClient,maakPlatformActivationClient} from '../agreementTemplateClient';
const origin='https://crm.example.invalid',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
const admin='00000000-0000-4000-8000-000000000001',employee='00000000-0000-4000-8000-000000000002';
describe.skipIf(process.env.BITO_PORTAL_GENERATION_CI!=='1')('template HTTP and restricted database',()=>{
 it('saves, records review and approves exact snapshots without releasing terms',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createTemplateFixtureDb}=await import('../../../../portal-server/template-db.mjs');
  const db=createTemplateFixtureDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_template_writer',password:'fixture_template_only'});
  const handler=maakInternalPublicationHttp({origin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='external'?externalIssuer:internalIssuer,subject:token==='employee'?employee:admin,emailVerified:true}),execute:async()=>{throw Error('unexpected route');},templates:db.execute,documents:db.documents,platformActivation:db.platformActivation});
  const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
  const client=maakTemplateClient(async()=>'admin',send);
  const docs=maakDocumentAdminClient(async()=>'admin',send);
  const activation=maakPlatformActivationClient(async()=>'admin',send);
  const key='synthetic_http_template';
  const save={actie:'opslaan' as const,key,expectedRevision:0,kind:'platform_nda' as const,language:'nl' as const,title:'Synthetic HTTP template',text:'Synthetic text'};
  const read={actie:'lezen' as const,key};
  try{
   const active=await activation.status();expect(active.latest?.versie).toBe(1);expect(active.current?.usable).toBe(true);
   expect(active.latest?.releaseId).toBe(active.current?.releaseId);
   await expect(maakPlatformActivationClient(async()=>'employee',send).status()).rejects.toThrow();
   await expect(activation.activate({actie:'activeren',releaseId:active.latest!.releaseId,expectedTermsId:active.current!.voorwaardenId,hash:'0'.repeat(64),bevestigd:true})).rejects.toThrow();
   const repeated=await activation.activate({actie:'activeren',releaseId:active.latest!.releaseId,expectedTermsId:active.current!.voorwaardenId,hash:active.latest!.hash,bevestigd:true});expect(repeated.versie).toBe(1);expect(repeated.voorwaardenId).toBe(active.current!.voorwaardenId);
   expect((await client.request(read)).concept).toBeNull();
   await expect(maakTemplateClient(async()=>'employee',send).request(save)).rejects.toThrow();
   await expect(maakTemplateClient(async()=>'external',send).request(read)).rejects.toThrow();
   expect((await client.request(save)).concept?.revision).toBe(1);
   await expect(client.request(save)).rejects.toThrow('revisie');
   await expect(client.request({actie:'goedkeuren',key,expectedRevision:1})).rejects.toThrow();
   const review=await client.request({actie:'beoordeling_registreren',key,expectedRevision:1,reviewer:'Synthetic reviewer',reviewReference:'Synthetic reference'});
   expect(review.beoordeeld).toBe(true);expect(review.laatsteVersie).toBeNull();
   const approve={actie:'goedkeuren' as const,key,expectedRevision:1};
   const approved=await client.request(approve);expect(approved.laatsteVersie?.conceptRevisie).toBe(1);
   expect(await client.request(approve)).toEqual(approved);
   const edited=await client.request({...save,expectedRevision:1,text:'Revised synthetic text'});
   expect(edited.beoordeeld).toBe(false);expect(edited.laatsteVersie).toEqual(approved.laatsteVersie);
   expect((await docs.history(key)).items[0].versie).toBeNull();
   await expect(docs.release({actie:'vrijgeven',key,expectedRevision:2,snapshotId:approved.laatsteVersie!.id,expectedReleaseId:null,bevestigd:true})).rejects.toThrow();
   await client.request({actie:'beoordeling_registreren',key,expectedRevision:2,reviewer:'Synthetic reviewer',reviewReference:'Synthetic review 2'});
   const v2=await client.request({actie:'goedkeuren',key,expectedRevision:2});
   const released=await docs.release({actie:'vrijgeven',key,expectedRevision:2,snapshotId:v2.laatsteVersie!.id,expectedReleaseId:null,bevestigd:true});expect(released.versie).toBe(1);
   const history=await docs.history(key);expect(history.items.map(i=>i.versie)).toEqual([1,null]);expect(history.items[0].tekst).toBe('Revised synthetic text');
   await expect(maakDocumentAdminClient(async()=>'employee',send).history(key)).rejects.toThrow();
   const raw=(token:string,releaseId:string)=>send('/api/internal/connect/document-pdf',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({key,releaseId})});
   const pdf=await raw('admin',released.id);expect(pdf.status).toBe(200);expect(Buffer.from(await pdf.arrayBuffer()).subarray(0,5).toString()).toBe('%PDF-');
   expect((await raw('employee',released.id)).status).toBe(403);expect((await raw('admin',approved.laatsteVersie!.id)).status).toBe(404);
  }finally{await db.close();}
 },30000);
});
