// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakConnectStagingRouter} from './connectStagingRouter';
import {maakLiveCrmAccess,protectConnectAccess} from './connectStagingComposition';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {maakVersionedTermsHttp} from './versionedTermsHttp';
import {maakOnboardingClient} from '../../../../portal/onboardingContract';
import {maakOnboardingReviewClient,type OnboardingReviewApprove} from '../onboardingReviewClient';
import {maakAccountInboxClient} from '../accountInboxClient';
import {maakAccountInboxService} from './accountInboxService';
const crmOrigin='https://crm.example.invalid',portalOrigin='https://connect.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
const accountId='20000000-0000-4000-8000-000000000196',admin='00000000-0000-4000-8000-000000000001',rel='00000000-0000-4000-8000-000000000010',subject='synthetic-verified-source-http';
const partij={naam:'synthetic',adres:'Synthetic street 1 1234 AB Synthetic city',land:'Nederland',registratienummer:'12345678',vertegenwoordiger:'synthetic'};
function sendTo(handler:(r:Request)=>Promise<Response>,origin:string){return ((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;}
describe.skipIf(process.env.BITO_PORTAL_GENERATION_CI!=='1')('verified CRM legal source HTTP',()=>{
 it('requires current provider email and prevents the legacy approval adapter from bypassing the source comparison',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createOnboardingReviewFixtureDb}=await import('../../../../portal-server/onboarding-review-db.mjs');
  const {createVersionedTermsFixtureDb}=await import('../../../../portal-server/versioned-terms-db.mjs');
  const {createInboxFixtureDb}=await import('../../../../portal-server/account-inbox-db.mjs');
  const {createLiveAccessFixtureDb}=await import('../../../../portal-server/live-access-db.mjs');
  let email='wrong@example.invalid';
  const verifyApplicant=async(issuer:string,s:string)=>({issuer,subject:s,emailVerified:issuer===externalIssuer&&s===subject,email});
  const config={host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_onboarding_review_worker',password:'fixture_onboarding_review_only',verifyApplicant};
  const strict=createOnboardingReviewFixtureDb({...config,requireLegalSource:true}),legacy=createOnboardingReviewFixtureDb(config);
  const ext=createVersionedTermsFixtureDb({host:config.host,port:config.port,database:config.database,user:'portal_ci_terms_worker',password:'fixture_terms_only'});
  const inboxDb=createInboxFixtureDb({host:config.host,port:config.port,database:config.database,user:'portal_ci_inbox_worker',password:'fixture_inbox_only'});
  const accessDb=createLiveAccessFixtureDb({host:config.host,port:config.port,database:config.database,user:'portal_ci_live_access_worker',password:'fixture_live_access_only'});
  const liveAccess=maakLiveCrmAccess(accessDb,externalIssuer,verifyApplicant);
  let protectedCalls=0;
  const protectedOffer=protectConnectAccess(async()=>{protectedCalls++;return new Response('synthetic authorized handler');},async()=>({issuer:externalIssuer,subject,emailVerified:true}),externalIssuer,liveAccess);
  const inbox=maakAccountInboxService({...inboxDb,externalIssuer,verifyApplicant});
  const internal=(review:typeof strict.review)=>maakInternalPublicationHttp({origin:crmOrigin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async()=>({issuer:internalIssuer,subject:admin,emailVerified:true}),execute:async()=>{throw Error('wrong route');},onboardingReview:review,accountInbox:inbox});
  const portal=maakVersionedTermsHttp({origin:portalOrigin,internalIssuer,externalIssuer,allowRequest:async()=>true,verify:async()=>({issuer:externalIssuer,subject,emailVerified:true}),platform:ext.platform,object:ext.object,onboarding:ext.onboarding});
  const routeConfig={environment:'staging' as const,enabled:true,origins:{crm:crmOrigin,portal:portalOrigin,seller:portalOrigin},productionOrigins:['https://production.example.invalid']};
  const route=maakConnectStagingRouter(routeConfig,{internal:internal(strict.review),terms:portal,offerList:protectedOffer});
  const oldRoute=maakConnectStagingRouter(routeConfig,{internal:internal(legacy.review)});
  const send=sendTo(route,crmOrigin),client=maakOnboardingReviewClient(async()=>'admin',send),old=maakOnboardingReviewClient(async()=>'admin',sendTo(oldRoute,crmOrigin)),account=maakAccountInboxClient(async()=>'admin',send),reg=maakOnboardingClient(async()=>'applicant',sendTo(route,portalOrigin));
  const offer=()=>route(new Request(portalOrigin+'/api/portal/aanbod',{method:'POST',headers:{Origin:portalOrigin,Authorization:'Bearer unchanged-token'}}));
  try{
   expect((await offer()).status).toBe(403);
   expect(protectedCalls).toBe(0);
   expect((await route(new Request(portalOrigin+'/api/internal/connect/accounts',{method:'POST',headers:{Origin:portalOrigin,Authorization:'Bearer admin'}}))).status).toBe(404);
   const w=await reg({actie:'lezen'});const p=await reg({actie:'bevestigen',versie:w.versie,hash:w.hash,accountRevision:0,partij,bevoegd:true,akkoord:true});if(p.status!=='registratieakkoord')throw Error('missing proof');
   const cmd:OnboardingReviewApprove={actie:'goedkeuren',accountId,expectedRevision:0,bewijs:p.bewijs,relatieId:rel,contactpersoonId:rel,partij,bevoegdheidGecontroleerd:true,partijGecontroleerd:true,referentie:'Synthetic verified source'};
   await expect(client.approve(cmd)).rejects.toThrow();
   email='legal-source@example.invalid';
   await expect(old.approve(cmd)).rejects.toThrow();
   const approved=await client.approve(cmd);expect(approved.akkoordOp).toBe(p.datum);
   expect((await offer()).status).toBe(200);expect(protectedCalls).toBe(1);
   email='changed@example.invalid';expect((await offer()).status).toBe(403);expect(protectedCalls).toBe(1);
   email='legal-source@example.invalid';
   await account.transition(accountId,1,'opschorten');
   expect((await offer()).status).toBe(403);expect(protectedCalls).toBe(1);
   const suspended=await client.readReactivation(accountId);if(!suspended.bewijs)throw Error('missing binding');
   const {registratiebewijs,akkoordbewijs,relatieId,contactpersoonId,partij:stored}=suspended.bewijs;
   const react={actie:'heractiveren' as const,accountId,expectedRevision:2,registratiebewijs,akkoordbewijs,relatieId,contactpersoonId,partij:stored,ongewijzigdGecontroleerd:true as const,referentie:'Synthetic renewed review'};
   email='wrong@example.invalid';await expect(client.reactivate(react)).rejects.toThrow();
   email='legal-source@example.invalid';await expect(old.reactivate(react)).rejects.toThrow();
   const restored=await client.reactivate(react);expect(restored.akkoordbewijs).toBe(approved.akkoordbewijs);expect(restored.akkoordOp).toBe(p.datum);
   expect((await offer()).status).toBe(200);expect(protectedCalls).toBe(2);
  }finally{await strict.close();await legacy.close();await ext.close();await inboxDb.close();await accessDb.close();}
 },30000);
});
