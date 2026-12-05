// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakVersionedTermsHttp} from './versionedTermsHttp';
import {maakOnboardingClient} from '../../../../portal/onboardingContract';
import {maakVersionedTermsClient} from '../../../../portal/versionedTermsContract';
import {receiptPage} from '../../../../portal/receiptContract';
import {maakOnboardingReviewClient,type OnboardingReviewApprove} from '../onboardingReviewClient';
const crmOrigin='https://crm.example.invalid',portalOrigin='https://connect.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
const accountId='20000000-0000-4000-8000-000000000193',admin='00000000-0000-4000-8000-000000000001',rel='00000000-0000-4000-8000-000000000010',subject='synthetic-replacement-http';
const partij={naam:'synthetic',adres:'Synthetic address',land:'Nederland',registratienummer:'12345678',vertegenwoordiger:'synthetic'};
function sendTo(handler:(r:Request)=>Promise<Response>,origin:string){return ((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;}
describe.skipIf(process.env.BITO_PORTAL_GENERATION_CI!=='1')('explicit personal proof replacement HTTP',()=>{
 it('requires fresh acceptance and administrator confirmation, retaining both downloadable receipts',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createOnboardingReviewFixtureDb}=await import('../../../../portal-server/onboarding-review-db.mjs');
  const {createVersionedTermsFixtureDb}=await import('../../../../portal-server/versioned-terms-db.mjs');
  const db=createOnboardingReviewFixtureDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_onboarding_review_worker',password:'fixture_onboarding_review_only',verifyApplicant:async(issuer:string,s:string)=>({issuer,subject:s,emailVerified:issuer===externalIssuer&&s===subject})});
  const extDb=createVersionedTermsFixtureDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_terms_worker',password:'fixture_terms_only'});
  const internal=maakInternalPublicationHttp({origin:crmOrigin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async()=>({issuer:internalIssuer,subject:admin,emailVerified:true}),execute:async()=>{throw Error('unexpected route');},onboardingReview:db.review});
  const external=maakVersionedTermsHttp({origin:portalOrigin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async()=>({issuer:externalIssuer,subject,emailVerified:true}),platform:extDb.platform,object:extDb.object,onboarding:extDb.onboarding,receipts:extDb.receipts});
  const extSend=sendTo(external,portalOrigin),client=maakOnboardingReviewClient(async()=>'admin',sendTo(internal,crmOrigin)),reg=maakOnboardingClient(async()=>'applicant',extSend),terms=maakVersionedTermsClient(async()=>'applicant',extSend);
  try{
   await expect(terms.platform({actie:'lezen'})).rejects.toThrow();
   const w=await reg({actie:'lezen'});expect(w.accountRevision).toBe(3);expect(w.status).toBe('akkoord_verplicht');
   const p=await reg({actie:'bevestigen',versie:w.versie,hash:w.hash,accountRevision:3,partij,bevoegd:true,akkoord:true});if(p.status!=='registratieakkoord')throw Error('missing proof');
   const review=await client.read(accountId);const previous=review.vervanging;if(!previous)throw Error('missing replacement candidate');expect(previous.zelfdePartij).toBe(true);
   const cmd:OnboardingReviewApprove={actie:'goedkeuren',accountId,expectedRevision:3,bewijs:p.bewijs,relatieId:rel,contactpersoonId:rel,partij,bevoegdheidGecontroleerd:true,partijGecontroleerd:true,referentie:'Synthetic independent replacement review'};
   await expect(client.approve(cmd)).rejects.toThrow();
   const result=await client.approve({...cmd,vervangAkkoordbewijs:previous.akkoordbewijs});expect(result.akkoordbewijs).not.toBe(previous.akkoordbewijs);expect(result.akkoordOp).toBe(p.datum);
   const current=await terms.platform({actie:'lezen'});expect(current.versie).toBe(w.versie);expect(current.bewijs).toBe(result.akkoordbewijs);
   const post=(path:string,body:unknown)=>extSend(path,{method:'POST',headers:{Authorization:'Bearer applicant','Content-Type':'application/json'},body:JSON.stringify(body)});
   const history=await post('/api/portal/akkoorden/historie',{cursor:null});expect(history.status).toBe(200);const rows=receiptPage.parse(await history.json()).items;
   const old=rows.find(x=>x.bewijs===previous.akkoordbewijs),latest=rows.find(x=>x.bewijs===result.akkoordbewijs);
   expect(old?.ingetrokken).toBe(true);expect(old?.vervangenDoor).toBe(result.akkoordbewijs);expect(latest?.vervangt).toBe(previous.akkoordbewijs);expect(latest?.bewijsrevisie).toBe(2);expect(latest?.versie).toBe(old?.versie);
   for(const bewijs of [previous.akkoordbewijs,result.akkoordbewijs]){const pdf=await post('/api/portal/akkoorden/bewijs-pdf',{bewijs});expect(pdf.status).toBe(200);expect(Buffer.from(await pdf.arrayBuffer()).subarray(0,5).toString()).toBe('%PDF-');}
  }finally{await db.close();await extDb.close();}
 },30000);
});
