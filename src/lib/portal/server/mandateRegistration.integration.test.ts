// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakConnectPublicatieClient} from '../connectPublicatieClient';
const enabled=process.env.BITO_PORTAL_GENERATION_CI==='1';
const origin='https://crm.example.invalid',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
const admin='00000000-0000-4000-8000-000000000001',nonstaff='00000000-0000-4000-8000-000000000003';
const objectId='20000000-0000-4000-8000-000000000171',other='20000000-0000-4000-8000-000000000172';
const inhoud={titel:'Bedrijfspand',regio:'Regio',vastgoedtype:'Bedrijfspand',samenvatting:'Gecontroleerd testobject',vraagprijs:500000,jaarhuur:35000,oppervlakte:300,verhuursituatie:null,strategie:null};
const kenmerken={oppervlakteType:'VVO' as const,huurgrondslag:null,prijsconditie:null,peildatum:null,adres:null,bouwjaar:null,energielabel:null,aantalEenheden:null,bestemming:null,vergunningstatus:null,transactievoorwaarden:null,rendementsbasisBevestigd:false};
describe.skipIf(!enabled)('written mandate HTTP and restricted DB',()=>{
 it('registers exact written approval from linked seller and terminates publication permission',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGUSER).toBe('postgres');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createInternalPublicationDb}=await import('../../../../portal-server/internal-publication-db.mjs');
  const db=createInternalPublicationDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_internal_publication',password:'fixture_internal_publication_only',ciFixture:true});
  const handler=maakInternalPublicationHttp({origin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='external'?externalIssuer:internalIssuer,subject:token==='nonstaff'?nonstaff:admin,emailVerified:true}),execute:db.execute});
  const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
  const client=maakConnectPublicatieClient(async()=>'admin',send);
  const raw=(token:string,body:unknown)=>handler(new Request(origin+'/api/internal/connect/publicatie',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}));
  try{
   const before=await client.lees(objectId);expect(before.mandaat?.status).toBe('ontbreekt');expect(before.mandaatPartijen).toEqual([{id:'30000000-0000-4000-8000-000000000171',label:'Mandate seller fixture'}]);
   const day=new Date(Date.now()-3600000);const akkoordOp=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',dateStyle:'short',timeStyle:'short'}).format(day).replace(' ','T');
   const later=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
   const cmd={actie:'mandaat_registreren' as const,expectedMandate:null,partijId:before.mandaatPartijen![0].id,vorm:'publicatie' as const,dagen:45 as const,nawerkingMaanden:12,akkoordOp,uiterlijkPubliceren:later,tekst:'Exact fixture terms',uitzonderingen:'Bestaande kandidaat',bewijs:'fixture signed agreement',kanaal:'overeenkomst' as const,niveau:'besloten' as const,locatie:'regio' as const,media:{fotos:false,documenten:false},gecontroleerd:true as const};
   expect((await raw('external',{objectId,...cmd})).status).toBe(401);
   expect((await raw('nonstaff',{objectId,...cmd})).status).toBe(403);
   expect((await raw('admin',{objectId,...cmd,gecontroleerd:false})).status).toBe(400);
   expect((await raw('admin',{objectId,...cmd,partijId:'30000000-0000-4000-8000-000000000172'})).status).toBe(422);
   const saved=await client.voerUit(objectId,cmd);expect(saved.mandaat?.status).toBe('akkoord');
   if(!saved.mandaat||saved.mandaat.status==='ontbreekt')throw Error('missing mandate');
   const id=saved.mandaat.id;
   expect((await raw('admin',{objectId,...cmd})).status).toBe(409);
   const ended=await client.voerUit(objectId,{actie:'mandaat_opzeggen',expectedMandate:id,reden:'Verkoper ziet af van platformpublicatie'});
   expect(ended.mandaat?.status).toBe('opgezegd');
   // Re-register after explicit termination, now without any contractual publication deadline.
   const renewed=await client.voerUit(objectId,{...cmd,expectedMandate:id,uiterlijkPubliceren:null});
   expect(renewed.mandaat).toMatchObject({status:'akkoord',uiterlijkPubliceren:null,start:null,einde:null});
   if(!renewed.mandaat||renewed.mandaat.status==='ontbreekt')throw Error('missing replacement mandate');
   expect(renewed.mandaat.id).not.toBe(id);
   expect((await client.lees(objectId)).mandaat).toMatchObject({id:renewed.mandaat.id,status:'akkoord',uiterlijkPubliceren:null});
   expect((await raw('admin',{objectId,...cmd,expectedMandate:renewed.mandaat.id,uiterlijkPubliceren:null})).status).toBe(409);
   expect((await client.lees(objectId)).mandaat).toEqual(renewed.mandaat);
  }finally{await db.close();}
 },30000);
});
