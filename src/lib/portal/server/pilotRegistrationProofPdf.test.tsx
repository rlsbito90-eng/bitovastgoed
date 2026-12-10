// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {createHash} from 'node:crypto';
import {checkPilotRegistrationProof,renderPilotRegistrationProof} from './pilotRegistrationProofPdf';
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const sha=(s:string)=>createHash('sha256').update(s,'utf8').digest('hex');
const datum='2026-12-10T00:00:00Z';
const doc=(n:number,title:string,text:string)=>({releaseId:id(n),version:1,title,text,hash:sha(text)});
const docs={terms:doc(1,'Fictieve voorwaarden','Fictieve gebruiksvoorwaarden.'),privacy:doc(2,'Fictieve privacyverklaring','Fictieve privacy-informatie.')};
const nda={status:'registratieakkoord',bewijs:id(3),accountRevision:2,versie:id(4),nummer:1,tekst:'Fictieve NDA.',hash:sha('Fictieve NDA.'),geldigTot:null,toegang:false,datum,partij:{naam:'Fictieve onderneming',adres:'Fictief adres',land:'Nederland',registratienummer:'12345678',vertegenwoordiger:'Fictieve vertegenwoordiger'}};
const legal={bewijs:id(5),ndaBewijs:nda.bewijs,datum,termsAccepted:true,terms:{releaseId:docs.terms.releaseId,hash:docs.terms.hash},privacy:{releaseId:docs.privacy.releaseId,hash:docs.privacy.hash}};
const raw={nda,legal};
describe('historical pilot registration PDF candidate',()=>{
 it('validates exact linked snapshots and renders PDF bytes',async()=>{
  expect(checkPilotRegistrationProof(raw,docs).legal.bewijs).toBe(id(5));
  const b=Buffer.from(await renderPilotRegistrationProof(raw,docs));
  expect(b.subarray(0,5).toString()).toBe('%PDF-');expect(b.length).toBeGreaterThan(1000);
 });
 it('rejects missing or inconsistent registration evidence',()=>{
  for(const x of [{...raw,legal:null},{...raw,legal:{...legal,ndaBewijs:id(9)}},{...raw,legal:{...legal,bewijs:nda.bewijs}},{...raw,legal:{...legal,termsAccepted:false}},{...raw,nda:{...nda,toegang:true}},{...raw,legal:{...legal,datum:'2026-12-09T00:00:00Z'}}])expect(()=>checkPilotRegistrationProof(x,docs)).toThrow();
 });
 it('rejects changed or substituted historical documents',()=>{
  for(const d of [{...docs,terms:{...docs.terms,text:'Gewijzigd'}},{...docs,privacy:{...docs.privacy,text:'Gewijzigd'}},{...docs,terms:{...docs.terms,releaseId:id(9)}},{...docs,terms:docs.privacy}])expect(()=>checkPilotRegistrationProof(raw,d)).toThrow();
  expect(()=>checkPilotRegistrationProof({...raw,nda:{...nda,tekst:'Gewijzigd'}},docs)).toThrow();
 });
});
