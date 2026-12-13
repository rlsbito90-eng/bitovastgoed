import {describe,it,expect,vi} from 'vitest';
import {LEGAL_DRAFT_BUNDLE_MAX_BYTES,parseLegalDraftBundle,importedDraftFor,unresolvedDraftFields,importMissingLegalDrafts} from './legalDraftBundle';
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

describe('explicit batch import of missing drafts',()=>{
 const second={...entry,key:'terms_of_use_nl',kind:'terms_of_use',title:'Voorwaarden'};
 const third={...entry,key:'privacy_notice_nl',kind:'privacy_notice',title:'Privacy'};
 const parsed=()=>parseLegalDraftBundle(JSON.stringify({...bundle,documents:[entry,second,third]}));
 it('preflights all documents, preserves existing versions, and independently rereads each new draft',async()=>{
  const existing={...second,title:'Bestaand',text:'Bestaande tekst',revision:7};
  const rows=new Map<string,any>([[second.key,existing]]);
  const request=vi.fn(async(c:any)=>{
   if(c.actie==='opslaan'){expect(c.expectedRevision).toBe(0);expect(rows.has(c.key)).toBe(false);const {actie,expectedRevision,...d}=c;rows.set(c.key,{...d,revision:1});}
   else expect(c.actie).toBe('lezen');
   return {key:c.key,concept:rows.get(c.key)??null,beoordeeld:false,laatsteVersie:null};
  });
  const result=await importMissingLegalDrafts({request},parsed(),new AbortController().signal);
  expect(result).toEqual({saved:[entry.key,third.key],skipped:[second.key]});
  expect(rows.get(second.key)).toBe(existing);
  expect(request.mock.calls.map(([c])=>[c.actie,c.key])).toEqual([['lezen',entry.key],['lezen',second.key],['lezen',third.key],['opslaan',entry.key],['lezen',entry.key],['opslaan',third.key],['lezen',third.key]]);
 });
 it('does not write anything when the preflight cannot verify every target',async()=>{
  const request=vi.fn(async(c:any)=>{if(c.key===second.key)throw Error('offline');return {key:c.key,concept:null,beoordeeld:false,laatsteVersie:null};});
  await expect(importMissingLegalDrafts({request},parsed(),new AbortController().signal)).rejects.toThrow();
  expect(request.mock.calls.every(([c])=>c.actie==='lezen')).toBe(true);
 });
 it('stops after an uncertain write without retrying or submitting the remaining documents',async()=>{
  const request=vi.fn(async(c:any)=>{if(c.actie==='opslaan')throw Error('timeout');return {key:c.key,concept:null,beoordeeld:false,laatsteVersie:null};});
  await expect(importMissingLegalDrafts({request},parsed(),new AbortController().signal)).rejects.toThrow();
  expect(request.mock.calls.filter(([c])=>c.actie==='opslaan').map(([c])=>c.key)).toEqual([entry.key]);
 });
 it('requires an exact independent readback and does not report unverified saves',async()=>{
  const progress=vi.fn();
  const request=vi.fn(async(c:any)=>{if(c.actie==='opslaan'){const {actie,expectedRevision,...d}=c;return {key:c.key,concept:{...d,revision:1},beoordeeld:false,laatsteVersie:null};}return {key:c.key,concept:null,beoordeeld:false,laatsteVersie:null};});
  await expect(importMissingLegalDrafts({request},parsed(),new AbortController().signal,progress)).rejects.toThrow('Conceptregistratie niet teruggelezen');
  expect(progress).not.toHaveBeenCalled();
  expect(request.mock.calls.filter(([c])=>c.actie==='opslaan')).toHaveLength(1);
 });
 it('rejects a fabricated reviewed or approved result and honors cancellation',async()=>{
  const request=vi.fn(async(c:any)=>{if(c.actie==='opslaan'){const {actie,expectedRevision,...d}=c;return {key:c.key,concept:{...d,revision:1},beoordeeld:true,laatsteVersie:null};}return {key:c.key,concept:null,beoordeeld:false,laatsteVersie:null};});
  await expect(importMissingLegalDrafts({request},parsed(),new AbortController().signal)).rejects.toThrow('Conceptregistratie niet bevestigd');
  const stop=new AbortController();stop.abort();request.mockClear();
  await expect(importMissingLegalDrafts({request},parsed(),stop.signal)).rejects.toThrow('Import onderbroken');
  expect(request).not.toHaveBeenCalled();
 });
});
