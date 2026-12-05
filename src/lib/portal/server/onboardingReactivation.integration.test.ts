// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakVersionedTermsHttp} from './versionedTermsHttp';
import {maakVersionedTermsClient} from '../../../../portal/versionedTermsContract';
import {maakOnboardingReviewClient,type ReactivationCommand} from '../onboardingReviewClient';
const crmOrigin='https://crm.example.invalid',portalOrigin='https://connect.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
const accountId='20000000-0000-4000-8000-000000000192',admin='00000000-0000-4000-8000-000000000001',employee='00000000-0000-4000-8000-000000000002',subject='synthetic-reactivation-http';
function sendTo(handler:(r:Request)=>Promise<Response>,origin:string){return ((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;}
describe.skipIf(process.env.BITO_PORTAL_GENERATION_CI!=='1')('suspended account reactivation HTTP',()=>{
 it('checks both identities and exact prior proof before restoring access',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createOnboardingReviewFixtureDb}=await import('../../../../portal-server/onboarding-review-db.mjs');
  const {createVersionedTermsFixtureDb}=await import('../../../../portal-server/versioned-terms-db.mjs');
  let verified=false;
  const reviewDb=createOnboardingReviewFixtureDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_onboarding_review_worker',password:'fixture_onboarding_review_only',verifyApplicant:async(issuer:string,s:string)=>({issuer,subject:s,emailVerified:verified&&issuer===externalIssuer&&s===subject})});
  const extDb=createVersionedTermsFixtureDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_terms_worker',password:'fixture_terms_only'});
  const internal=maakInternalPublicationHttp({origin:crmOrigin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='external'?externalIssuer:internalIssuer,subject:token==='employee'?employee:admin,emailVerified:true}),execute:async()=>{throw Error('unexpected route');},onboardingReview:reviewDb.review});
  const external=maakVersionedTermsHttp({origin:portalOrigin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async()=>({issuer:externalIssuer,subject,emailVerified:true}),platform:extDb.platform,object:extDb.object,onboarding:extDb.onboarding,receipts:extDb.receipts});
  const send=sendTo(internal,crmOrigin),client=maakOnboardingReviewClient(async()=>'admin',send),terms=maakVersionedTermsClient(async()=>'applicant',sendTo(external,portalOrigin));
  try{
   await expect(terms.platform({actie:'lezen'})).rejects.toThrow();
   await expect(maakOnboardingReviewClient(async()=>'employee',send).readReactivation(accountId)).rejects.toThrow();
   await expect(maakOnboardingReviewClient(async()=>'external',send).readReactivation(accountId)).rejects.toThrow();
   const w=await client.readReactivation(accountId);expect(w.revision).toBe(2);if(!w.bewijs)throw Error('missing proof');
   const {registratiebewijs,akkoordbewijs,relatieId,contactpersoonId,partij,datum}=w.bewijs;
   const cmd:ReactivationCommand={actie:'heractiveren',accountId,expectedRevision:w.revision,registratiebewijs,akkoordbewijs,relatieId,contactpersoonId,partij,ongewijzigdGecontroleerd:true,referentie:'Synthetic renewed review'};
   await expect(client.reactivate(cmd)).rejects.toThrow();
   verified=true;
   await expect(client.reactivate({...cmd,partij:{...partij,adres:'changed'}})).rejects.toThrow();
   await expect(terms.platform({actie:'lezen'})).rejects.toThrow();
   const result=await client.reactivate(cmd);expect(result.revision).toBe(3);expect(result.akkoordbewijs).toBe(akkoordbewijs);expect(result.akkoordOp).toBe(datum);
   const current=await terms.platform({actie:'lezen'});expect(current.status).toBe('geaccepteerd');expect(current.bewijs).toBe(akkoordbewijs);expect(current.datum).toBe(datum);
   await expect(client.reactivate(cmd)).rejects.toThrow();
  }finally{await reviewDb.close();await extDb.close();}
 },30000);
});
