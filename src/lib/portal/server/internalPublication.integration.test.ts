// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakConnectPublicatieClient} from '../connectPublicatieClient';
const enabled=process.env.BITO_PORTAL_GENERATION_CI==='1';
const origin='https://crm.example.invalid',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
const admin='00000000-0000-4000-8000-000000000001',nonstaff='00000000-0000-4000-8000-000000000003';
const objectId='20000000-0000-4000-8000-000000000101',other='20000000-0000-4000-8000-000000000102';
const inhoud={titel:'Bedrijfspand',regio:'Regio',vastgoedtype:'Bedrijfspand',samenvatting:'Gecontroleerd testobject',vraagprijs:500000,jaarhuur:35000,oppervlakte:300,verhuursituatie:null,strategie:null};
const kenmerken={oppervlakteType:'VVO' as const,huurgrondslag:null,prijsconditie:null,peildatum:null,adres:null,bouwjaar:null,energielabel:null,aantalEenheden:null,bestemming:null,vergunningstatus:null,transactievoorwaarden:null,rendementsbasisBevestigd:false};
describe.skipIf(!enabled)('internal publication client, HTTP and restricted DB',()=>{
 it('creates, saves, links existing consent, releases; rejects external and nonstaff identities',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGUSER).toBe('postgres');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createInternalPublicationDb}=await import('../../../../portal-server/internal-publication-db.mjs');
  const db=createInternalPublicationDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_internal_publication',password:'fixture_internal_publication_only',ciFixture:true});
  const handler=maakInternalPublicationHttp({origin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='external'?externalIssuer:internalIssuer,subject:token==='nonstaff'?nonstaff:admin,emailVerified:true}),execute:db.execute});
  const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
  const client=maakConnectPublicatieClient(async()=>'admin',send);
  const raw=(token:string,body:unknown)=>handler(new Request(origin+'/api/internal/connect/publicatie',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}));
  try{
   expect((await raw('external',{objectId,actie:'lezen'})).status).toBe(401);
   expect((await raw('nonstaff',{objectId,actie:'lezen'})).status).toBe(403);
   expect((await raw('admin',{objectId,actie:'lezen',actor:admin})).status).toBe(400);
   expect((await client.lees(objectId)).concept).toBeNull();
   const created=await client.voerUit(objectId,{actie:'aanmaken_standaard',inhoud,kenmerken});
   const id=created.concept!.id;expect(created.concept?.revision).toBe(2);expect(created.concept?.verkoperToestemmingVersie).toBeNull();
   expect((await raw('admin',{objectId:other,actie:'publiceren',id,expectedRevision:2})).status).toBe(404);
   expect((await raw('admin',{objectId,actie:'publiceren',id,expectedRevision:2})).status).toBe(422);
   const saved=await client.voerUit(objectId,{actie:'opslaan_geheel',id,expectedRevision:2,wijzigingen:{niveau:'besloten',inhoud,teaser:null,relatieMachtigingen:[],accountMachtigingen:[]},kenmerken:{...kenmerken,vergunningstatus:'Niet vergund'}});
   expect(saved.concept?.revision).toBe(4);
   expect((await raw('admin',{objectId,actie:'toestemming_koppelen',id,expectedRevision:2})).status).toBe(409);
   const consent=await client.voerUit(objectId,{actie:'toestemming_koppelen',id,expectedRevision:4});
   expect(consent.concept?.verkoperToestemmingVersie).toBeTruthy();
   const released=await client.voerUit(objectId,{actie:'publiceren',id,expectedRevision:5});
   expect(released.concept?.status).toBe('gepubliceerd');expect(released.kenmerken?.vergunningstatus).toBe('Niet vergund');
   expect(JSON.stringify(released)).not.toContain('internal canary');
  }finally{await db.close();}
 },30000);
});
