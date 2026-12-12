import {describe,it,expect} from 'vitest';
import {LEGAL_DRAFT_BUNDLE_MAX_BYTES,parseLegalDraftBundle,importedDraftFor,unresolvedDraftFields} from './legalDraftBundle';
const entry={key:'platform_nda_nl',kind:'platform_nda',language:'nl',title:'Test NDA',text:'Fictieve tekst [naam].'};
const bundle={format:'bito-connect-draft-bundle-v1',status:'concept',documents:[entry]};
describe('local concept bundle',()=>{
 it('preserves exact source text and selects only requested catalog key',()=>{
  const text='  Fictieve tekst [naam].\n\nTweede alinea.  ';
  const b=parseLegalDraftBundle(JSON.stringify({...bundle,documents:[{...entry,text}]}));
  expect(importedDraftFor(b,entry.key)?.text).toBe(text);
  expect(importedDraftFor(b,'terms_of_use_nl')).toBeNull();
  expect(unresolvedDraftFields(text)).toEqual(['[naam]']);
  expect(unresolvedDraftFields('[naam] [naam] [adres]')).toEqual(['[naam]','[adres]']);
 });
 it('rejects unknown, duplicate, mismatched and malformed records',()=>{
  for(const docs of [[entry,entry],[{...entry,key:'unknown_nl'}],[{...entry,kind:'buyer_fee'}],[{...entry,language:'en'}],[{...entry,text:' '}],[{...entry,text:'a'.repeat(12001)}],[{...entry,approved:true}],[{...entry,revision:1}]])
   expect(()=>parseLegalDraftBundle(JSON.stringify({...bundle,documents:docs}))).toThrow();
  for(const b of [{...bundle,status:'approved'},{...bundle,releaseId:'synthetic'},{...bundle,documents:[]}])
   expect(()=>parseLegalDraftBundle(JSON.stringify(b))).toThrow();
  expect(()=>parseLegalDraftBundle(' '.repeat(LEGAL_DRAFT_BUNDLE_MAX_BYTES+1))).toThrow();
 });
});

it('supports all sixteen catalog documents including the separate seller instruction and seller fee',async()=>{
 const {templateCatalog}=await import('./agreementTemplateClient');
 expect(templateCatalog).toHaveLength(16);
 const documents=templateCatalog.map(c=>({key:c.key,kind:c.kind,language:c.language,title:c.title,text:'Fictieve concepttekst'}));
 const parsed=parseLegalDraftBundle(JSON.stringify({...bundle,documents}));
 expect(parsed.documents).toHaveLength(16);
 expect(importedDraftFor(parsed,'seller_engagement_nl')?.kind).toBe('seller_engagement');
 expect(importedDraftFor(parsed,'seller_fee_nl')?.kind).toBe('seller_fee');
 expect(importedDraftFor(parsed,'seller_mandate_nl')?.kind).toBe('seller_mandate');
});
