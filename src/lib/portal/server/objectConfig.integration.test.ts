// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakVersionedTermsHttp} from './versionedTermsHttp';
import {maakConnectPublicatieClient} from '../connectPublicatieClient';
import {maakObjectConfigClient,newObjectTermsSelection,type ObjectTermsSelection} from '../objectTermsConfigClient';
import {maakVersionedTermsClient} from '../../../../portal/versionedTermsContract';
const crmOrigin='https://crm.example.invalid',portalOrigin='https://connect.example.invalid';
const internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
const admin='00000000-0000-4000-8000-000000000001',employee='00000000-0000-4000-8000-000000000002',objectId='20000000-0000-4000-8000-000000000161';
function sendTo(handler:(r:Request)=>Promise<Response>,origin:string){return ((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;}
describe.skipIf(process.env.BITO_PORTAL_GENERATION_CI!=='1')('object configuration end-to-end acceptance',()=>{
 it('reviews exact assembled text, publishes atomically, accepts both agreements and reuses them on republish',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createInternalPublicationDb}=await import('../../../../portal-server/internal-publication-db.mjs');
  const {createVersionedTermsFixtureDb}=await import('../../../../portal-server/versioned-terms-db.mjs');
  const db=createInternalPublicationDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_internal_publication',password:'fixture_internal_publication_only',ciFixture:true});
  const ext=createVersionedTermsFixtureDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_terms_worker',password:'fixture_terms_only'});
  const internal=maakInternalPublicationHttp({origin:crmOrigin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='external'?externalIssuer:internalIssuer,subject:token==='employee'?employee:admin,emailVerified:true}),execute:db.execute,objectConfig:db.objectConfig});
  const external=maakVersionedTermsHttp({origin:portalOrigin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:externalIssuer,subject:token==='pending'?'http-pending':'http-approved',emailVerified:true}),platform:ext.platform,object:ext.object,receipts:ext.receipts});
  const send=sendTo(internal,crmOrigin),portalSend=sendTo(external,portalOrigin),pub=maakConnectPublicatieClient(async()=>'admin',send),config=maakObjectConfigClient(async()=>'admin',send),terms=maakVersionedTermsClient(async()=>'approved',portalSend);
  try{
   let w=await pub.lees(objectId);const id=w.concept!.id;let rev=w.concept!.revision;
   const scope={publicationId:id,objectId};
   const read={actie:'lezen' as const,...scope};expect((await config(read)).config).toBeNull();
   await expect(maakObjectConfigClient(async()=>'employee',send)(read)).rejects.toThrow();
   const selection:ObjectTermsSelection={...newObjectTermsSelection(),clauses:[{key:'c01'}]};
   const save={actie:'opslaan' as const,...scope,expectedPublicationRevision:rev,expectedConfigRevision:0,selection};
   const saved=await config(save);expect(saved.config?.fee).toBe('Synthetic fee 2,00% ex btw');expect(saved.config?.reviewed).toBe(false);
   await expect(pub.voerUit(objectId,{actie:'publiceren',id,expectedRevision:rev,expectedConfigRevision:1})).rejects.toThrow();
   const reviewed=await config({actie:'beoordelen',...scope,expectedPublicationRevision:rev,expectedConfigRevision:1,reviewer:'Synthetic reviewer',reference:'Synthetic HTTP review'});
   expect(reviewed.config?.reviewed).toBe(true);
   await expect(pub.voerUit(objectId,{actie:'publiceren',id,expectedRevision:rev})).rejects.toThrow();
   await expect(pub.voerUit(objectId,{actie:'publiceren',id,expectedRevision:rev,expectedConfigRevision:2})).rejects.toThrow();
   w=await pub.voerUit(objectId,{actie:'publiceren',id,expectedRevision:rev,expectedConfigRevision:1});rev=w.concept!.revision;
   expect(w.concept?.status).toBe('gepubliceerd');
   const ndaTarget={id,revision:rev,soort:'object_nda' as const},feeTarget={id,revision:rev,soort:'buyer_fee' as const};
   const nda=await terms.object({actie:'lezen',...ndaTarget});expect(nda.status).toBe('akkoord_verplicht');
   await expect(terms.object({actie:'lezen',...feeTarget})).rejects.toThrow();
   if(nda.status!=='akkoord_verplicht')throw Error('Unexpected NDA');
   const ndaProof=await terms.object({actie:'bevestigen',...ndaTarget,versie:nda.versie,hash:nda.hash,bevoegd:true,akkoord:true});expect(ndaProof.bewijs).toBeTruthy();
   const fee=await terms.object({actie:'lezen',...feeTarget});expect(fee.status).toBe('akkoord_verplicht');
   if(fee.status!=='akkoord_verplicht')throw Error('Unexpected fee');
   expect(fee.percentageBp).toBe(200);
   const feeProof=await terms.object({actie:'bevestigen',...feeTarget,versie:fee.versie,hash:fee.hash,bevoegd:true,akkoord:true});
   w=await pub.voerUit(objectId,{actie:'pauzeren',id,expectedRevision:rev});w=await pub.voerUit(objectId,{actie:'publiceren',id,expectedRevision:w.concept!.revision,expectedConfigRevision:1});
   expect((await terms.object({actie:'lezen',...ndaTarget,revision:w.concept!.revision})).bewijs).toBe(ndaProof.bewijs);
   expect((await terms.object({actie:'lezen',...feeTarget,revision:w.concept!.revision})).bewijs).toBe(feeProof.bewijs);
   await expect(terms.object({actie:'lezen',...feeTarget})).rejects.toThrow();
  }finally{await db.close();await ext.close();}
 },30000);
});
