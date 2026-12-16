import {describe,it,expect} from 'vitest';
import {sellerLegalCommand,matchesSellerLegalResponse,maakSellerLegalClient} from '../../../portal/sellerLegalContract';
import {legalDocumentReferences} from '../../../portal/pilotLegalContract';
const docs={terms:{releaseId:'de000000-0000-4000-8000-000000000001',version:1,hash:'a'.repeat(64),title:'Voorwaarden',text:'Voorwaarden'},privacy:{releaseId:'de000000-0000-4000-8000-000000000002',version:1,hash:'b'.repeat(64),title:'Privacy',text:'Privacy'}};
const refs=legalDocumentReferences(docs);
const cmd=sellerLegalCommand.parse({actie:'bevestigen',legal:{...refs,termsAccepted:true}});
describe('seller legal registration',()=>{
 it('requires explicit terms acceptance and exact references, not marketing consent',()=>{
  expect(sellerLegalCommand.safeParse({actie:'bevestigen',legal:{...refs,termsAccepted:false}}).success).toBe(false);
  expect(sellerLegalCommand.safeParse({actie:'bevestigen',legal:{...refs,termsAccepted:true,privacyConsent:true}}).success).toBe(false);
  expect(matchesSellerLegalResponse({accepted:true,refs},cmd,docs).accepted).toBe(true);
  expect(()=>matchesSellerLegalResponse({accepted:false,refs},cmd,docs)).toThrow();
  expect(()=>matchesSellerLegalResponse({accepted:true,refs:{...refs,privacy:{...refs.privacy,hash:'c'.repeat(64)}}},cmd,docs)).toThrow();
  expect(matchesSellerLegalResponse({accepted:false,refs},{actie:'lezen'},docs).accepted).toBe(false);
 });
 it('uses the verified session and exact same-origin route',async()=>{
  const send:typeof fetch=async(input,init)=>{
   expect(input).toBe('/api/verkoper/toegang-aanvragen');expect(init?.method).toBe('POST');
   expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token');
   expect(JSON.parse(String(init?.body))).toEqual(cmd);
   return new Response(JSON.stringify({accepted:true,refs}),{headers:{'Content-Type':'application/json'}});
  };
  expect((await maakSellerLegalClient(async()=> 'token',docs,send)(cmd)).accepted).toBe(true);
  await expect(maakSellerLegalClient(async()=>null,docs,send)(cmd)).rejects.toThrow();
 });
});
