// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakVersionedTermsHttp} from './versionedTermsHttp';
import {maakOnboardingClient} from '../../../../portal/onboardingContract';
const origin='https://connect.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
const partij={naam:'Synthetic Company',adres:'Synthetic address 1',land:'Nederland',registratienummer:'12345678',vertegenwoordiger:'Synthetic Representative'};
describe.skipIf(process.env.BITO_PORTAL_GENERATION_CI!=='1')('registration NDA actual HTTP and restricted fixture DB',()=>{
 it('only exposes official text to verified pending account and records no access',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createVersionedTermsFixtureDb}=await import('../../../../portal-server/versioned-terms-db.mjs');
  const db=createVersionedTermsFixtureDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_terms_worker',password:'fixture_terms_only'});
  const handler=maakVersionedTermsHttp({origin,externalIssuer,internalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='internal'?internalIssuer:externalIssuer,subject:token==='approved'?'http-approved':token==='revoked'?'http-revoked':'http-pending',emailVerified:token!=='unverified'}),platform:db.platform,object:db.object,onboarding:db.onboarding});
  const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
  const client=maakOnboardingClient(async()=>'pending',send);
  try{
   const first=await client({actie:'lezen'});expect(first.status).toBe('akkoord_verplicht');expect(first.toegang).toBe(false);expect(first.nummer).toBe(1);
   for(const token of ['approved','revoked','internal','unverified'])await expect(maakOnboardingClient(async()=>token,send)({actie:'lezen'})).rejects.toThrow();
   const pdf=await send('/api/portal/akkoorden/registratie-pdf',{method:'POST',headers:{Authorization:'Bearer pending','Content-Type':'application/json'},body:JSON.stringify({versie:first.versie,hash:first.hash})});expect(pdf.status).toBe(200);expect(Buffer.from(await pdf.arrayBuffer()).subarray(0,5).toString()).toBe('%PDF-');
   const cmd={actie:'bevestigen' as const,versie:first.versie,hash:first.hash,accountRevision:first.accountRevision,partij,bevoegd:true as const,akkoord:true as const};
   await expect(client({...cmd,hash:'0'.repeat(64)})).rejects.toThrow();
   const proof=await client(cmd);expect(proof.status).toBe('registratieakkoord');expect(proof.toegang).toBe(false);expect(proof.partij).toEqual(partij);expect(await client(cmd)).toEqual(proof);
   await expect(client({...cmd,partij:{...partij,naam:'Other'}})).rejects.toThrow();
   const denied=await send('/api/portal/akkoorden/platform',{method:'POST',headers:{Authorization:'Bearer pending','Content-Type':'application/json'},body:'{"actie":"lezen"}'});expect(denied.status).toBe(404);
  }finally{await db.close();}
 },30000);
});
