// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakVersionedTermsHttp} from './versionedTermsHttp';
import {maakVersionedTermsClient} from '../../../../portal/versionedTermsContract';
const origin='https://connect.example.invalid',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
describe.skipIf(process.env.BITO_PORTAL_GENERATION_CI!=='1')('versioned terms HTTP and restricted database',()=>{
 it('records exact platform evidence once, rejects pending identity and stale hash',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createVersionedTermsFixtureDb}=await import('../../../../portal-server/versioned-terms-db.mjs');
  const db=createVersionedTermsFixtureDb({host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',user:'portal_ci_terms_worker',password:'fixture_terms_only'});
  const handler=maakVersionedTermsHttp({origin,externalIssuer,internalIssuer,allowRequest:async()=>true,verify:async token=>({issuer:token==='internal'?internalIssuer:externalIssuer,subject:token==='pending'?'http-pending':'http-approved',emailVerified:true}),platform:db.platform,object:db.object});
  const send=((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',origin);return handler(new Request(origin+path,{...init,headers}));}) as typeof fetch;
  const client=maakVersionedTermsClient(async()=>'approved',send);
  try{
   const terms=await client.platform({actie:'lezen'});
   expect(terms.status).toBe('akkoord_verplicht');expect(terms.tekst).toBe('Synthetic HTTP platform terms');
   const cmd={actie:'bevestigen' as const,versie:terms.versie,hash:terms.hash,bevoegd:true as const,akkoord:true as const};
   await expect(client.platform({...cmd,hash:'0'.repeat(64)})).rejects.toThrow();
   await expect(maakVersionedTermsClient(async()=>'pending',send).platform(cmd)).rejects.toThrow();
   await expect(maakVersionedTermsClient(async()=>'internal',send).platform(cmd)).rejects.toThrow();
   const proof=await client.platform(cmd);expect(proof.status).toBe('geaccepteerd');expect(proof.bewijs).toBeTruthy();
   expect(await client.platform(cmd)).toEqual(proof);expect(await client.platform({actie:'lezen'})).toEqual(proof);
   await expect(client.object({actie:'lezen',id:'20000000-0000-4000-8000-000000000999',revision:1,soort:'buyer_fee'})).rejects.toThrow();
  }finally{await db.close();}
 },30000);
});
