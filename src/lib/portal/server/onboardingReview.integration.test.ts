// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakVersionedTermsHttp} from './versionedTermsHttp';
import {maakOnboardingClient} from '../../../../portal/onboardingContract';
import {receiptPage} from '../../../../portal/receiptContract';
import {maakVersionedTermsClient} from '../../../../portal/versionedTermsContract';
import {maakOnboardingReviewClient,type OnboardingReviewApprove} from '../onboardingReviewClient';
const crmOrigin='https://crm.example.invalid',portalOrigin='https://connect.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
const accountId='20000000-0000-4000-8000-000000000191',admin='00000000-0000-4000-8000-000000000001',employee='00000000-0000-4000-8000-000000000002',rel='00000000-0000-4000-8000-000000000010';
const partij={naam:'synthetic',adres:'Synthetic address 1',land:'Nederland',registratienummer:'12345678',vertegenwoordiger:'synthetic'};
function sendTo(handler:(r:Request)=>Promise<Response>,origin:string){return ((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;}
describe.skipIf(process.env.BITO_PORTAL_GENERATION_CI!=='1')('registration review atomic HTTP binding',()=>{
 it('revalidates identity, binds reviewed proof and opens existing NDA gate without repeat consent',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createOnboardingReviewFixtureDb}=await import('../../../../portal-server/onboarding-review-db.mjs');
  const {createVersionedTermsFixtureDb}=await import('../../../../portal-server/versioned-terms-db.mjs');
  let identityVerified=false;
  const reviewDb=createOnboardingReviewFixtureDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_onboarding_review_worker',password:'fixture_onboarding_review_only',verifyApplicant:async(issuer:string,subject:string)=>({issuer,subject,emailVerified:identityVerified&&issuer===externalIssuer&&subject==='synthetic-review-http'})});
  const extDb=createVersionedTermsFixtureDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_terms_worker',password:'fixture_terms_only'});
  const internal=maakInternalPublicationHttp({origin:crmOrigin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='external'?externalIssuer:internalIssuer,subject:token==='employee'?employee:admin,emailVerified:true}),execute:async()=>{throw Error('unexpected route');},onboardingReview:reviewDb.review});
  const external=maakVersionedTermsHttp({origin:portalOrigin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async()=>({issuer:externalIssuer,subject:'synthetic-review-http',emailVerified:true}),platform:extDb.platform,object:extDb.object,onboarding:extDb.onboarding,receipts:extDb.receipts});
  const send=sendTo(internal,crmOrigin),extSend=sendTo(external,portalOrigin),client=maakOnboardingReviewClient(async()=>'admin',send),reg=maakOnboardingClient(async()=>'applicant',extSend),terms=maakVersionedTermsClient(async()=>'applicant',extSend);
  try{
   expect((await client.read(accountId)).bewijs).toBeNull();
   await expect(maakOnboardingReviewClient(async()=>'employee',send).read(accountId)).rejects.toThrow();
   await expect(maakOnboardingReviewClient(async()=>'external',send).read(accountId)).rejects.toThrow();
   const w=await reg({actie:'lezen'});const proof=await reg({actie:'bevestigen',versie:w.versie,hash:w.hash,accountRevision:w.accountRevision,partij,bevoegd:true,akkoord:true});
   if(proof.status!=='registratieakkoord')throw Error('missing proof');
   const workspace=await client.read(accountId);expect(workspace.bewijs?.id).toBe(proof.bewijs);expect(workspace.bewijs?.actueel).toBe(true);
   const cmd:OnboardingReviewApprove={actie:'goedkeuren',accountId,expectedRevision:workspace.revision,bewijs:proof.bewijs,relatieId:rel,contactpersoonId:rel,partij,bevoegdheidGecontroleerd:true,partijGecontroleerd:true,referentie:'Synthetic manual review'};
   await expect(client.approve(cmd)).rejects.toThrow();await expect(terms.platform({actie:'lezen'})).rejects.toThrow();
   identityVerified=true;
   await expect(client.approve({...cmd,partij:{...partij,naam:'wrong'}})).rejects.toThrow();
   const correction={actie:'correctie' as const,accountId,expectedRevision:workspace.revision,bewijs:proof.bewijs,reden:'partijgegevens' as const,referentie:'Synthetic wrong address'};
   await expect(maakOnboardingReviewClient(async()=>'employee',send).correct(correction)).rejects.toThrow();
   const requested=await client.correct(correction);expect(requested.status).toBe('in_beoordeling');expect(requested.vervangenBewijs).toBe(proof.bewijs);
   await expect(client.correct(correction)).rejects.toThrow();await expect(client.approve(cmd)).rejects.toThrow();
   const reopened=await reg({actie:'lezen'});expect(reopened.status).toBe('akkoord_verplicht');if(reopened.status!=='akkoord_verplicht')throw Error('registration not reopened');
   expect(reopened.correctieReden).toBe('partijgegevens');expect(reopened.accountRevision).toBe(1);expect(reopened.toegang).toBe(false);expect(reopened).not.toHaveProperty('referentie');
   const newParty={...partij,adres:'Correct synthetic address 2'};
   const newProof=await reg({actie:'bevestigen',versie:reopened.versie,hash:reopened.hash,accountRevision:reopened.accountRevision,partij:newParty,bevoegd:true,akkoord:true});
   if(newProof.status!=='registratieakkoord')throw Error('new proof missing');
   expect(newProof.bewijs).not.toBe(proof.bewijs);
   const accepted=await client.approve({...cmd,expectedRevision:1,bewijs:newProof.bewijs,partij:newParty});expect(accepted.akkoordOp).toBe(newProof.datum);expect(accepted.registratiebewijs).toBe(newProof.bewijs);
   const current=await terms.platform({actie:'lezen'});expect(current.status).toBe('geaccepteerd');expect(current.bewijs).toBe(accepted.akkoordbewijs);expect(current.datum).toBe(newProof.datum);
   const postReceipt=(path:string,body:unknown)=>extSend(path,{method:'POST',headers:{Authorization:'Bearer applicant','Content-Type':'application/json'},body:JSON.stringify(body)});
   const history=await postReceipt('/api/portal/akkoorden/historie',{cursor:null});expect(history.status).toBe(200);
   const row=receiptPage.parse(await history.json()).items.find(x=>x.bewijs===accepted.akkoordbewijs);
   expect(row?.registratie?.partij).toEqual(newParty);expect(row?.registratie?.bewijs).toBe(newProof.bewijs);expect(row?.datum).toBe(newProof.datum);expect(row?.registratie?.gecontroleerdOp).toBeTruthy();expect(row?.registratie).not.toHaveProperty('referentie');
   const pdf=await postReceipt('/api/portal/akkoorden/bewijs-pdf',{bewijs:accepted.akkoordbewijs});expect(pdf.status).toBe(200);expect(Buffer.from(await pdf.arrayBuffer()).subarray(0,5).toString()).toBe('%PDF-');
   expect((await postReceipt('/api/portal/akkoorden/bewijs-pdf',{bewijs:proof.bewijs})).status).toBe(404);
   await expect(client.approve(cmd)).rejects.toThrow();await expect(reg({actie:'lezen'})).rejects.toThrow();
  }finally{await reviewDb.close();await extDb.close();}
 },30000);
});
