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

import {legalFieldRegistry,inspectLegalPreviewFields,makeLegalDraftPreview,type LegalPreviewKey} from './legalDraftBundlePreview';
const operator={revision:3,legalName:'Fictieve Exploitant BV',place:'Teststad',address:'Teststraat 1',kvk:'12345678',contact:'contact@example.invalid',privacyContact:'privacy@example.invalid'};
function previewFixture(key:LegalPreviewKey){
 const e=legalFieldRegistry[key];
 return {key,kind:e.kind,language:'nl',title:'Fictief concept',revision:1,text:'Fictieve tekst. '+e.fields.map(f=>'['+f.label+']').join(' | ')};
}
describe('typed legal concept preview — no release or persistence',()=>{
 it('maps all sixteen template identities and all fifty-nine occurrences without conflating privacy fields',()=>{
  const keys=Object.keys(legalFieldRegistry) as LegalPreviewKey[];
  expect(keys).toHaveLength(16);
  expect(keys.reduce((n,k)=>n+legalFieldRegistry[k].fields.length,0)).toBe(59);
  expect(keys.filter(k=>legalFieldRegistry[k].fields.length===0)).toHaveLength(4);
  for(const key of keys)expect(inspectLegalPreviewFields(previewFixture(key)).fields).toEqual(legalFieldRegistry[key].fields);
  const privacy=legalFieldRegistry.privacy_notice_nl.fields.filter(f=>f.label==='invullen');
  expect(privacy.map(f=>f.id)).toEqual(['transfer_safeguards','missing_data_consequence']);
 });
 it('derives recurring identity fields from one explicitly versioned profile',()=>{
  const draft=previewFixture('platform_nda_nl');
  const p=makeLegalDraftPreview(draft,operator,{});
  expect(p.text).toBe('Fictieve tekst. Fictieve Exploitant BV | Teststad | Teststraat 1 | 12345678');
  expect(p.status).toBe('preview_only');expect(p.sourceRevision).toBe(1);expect(p.operatorRevision).toBe(3);
  expect(p.sourceText).toBe(draft.text);expect(Object.isFrozen(p)).toBe(true);
  expect(()=>makeLegalDraftPreview(draft,operator,{operator_name:'Override'})).toThrow('parameter_set_mismatch');
  expect(()=>makeLegalDraftPreview(draft,{...operator,kvk:''},{})).toThrow();
 });
 it('requires every buyer fee parameter explicitly and renders integer basis points deterministically',()=>{
  const draft=previewFixture('buyer_fee_nl');
  const v={transaction_scope:'Fictief object 1, revisie 2',buyer_work:'Introductie en begeleiding',fee_bp:150,fee_basis:'Uiteindelijke koopsom exclusief btw',payment:'Binnen 14 dagen na levering'};
  const p=makeLegalDraftPreview(draft,operator,v);
  expect(p.text).toContain('1,50 | Uiteindelijke koopsom exclusief btw');
  expect(p.text).not.toMatch(/[\[\]{}]/);
  for(const fee_bp of [0,-1,150.5,10001,'150',NaN])expect(()=>makeLegalDraftPreview(draft,operator,{...v,fee_bp})).toThrow();
  const {payment,...missing}=v;
  expect(()=>makeLegalDraftPreview(draft,operator,missing)).toThrow('parameter_set_mismatch');
  expect(()=>makeLegalDraftPreview(draft,operator,{...v,extra:'x'})).toThrow('parameter_set_mismatch');
  expect(()=>makeLegalDraftPreview(draft,operator,{...v,payment:'[open]'})).toThrow();
  expect(()=>makeLegalDraftPreview(draft,operator,{...v,buyer_work:'{{injected}}'})).toThrow();
 });
 it('blocks unsupported, changed, malformed and incomplete source mappings',()=>{
  const d=previewFixture('platform_nda_nl');
  for(const draft of [{...d,kind:'buyer_fee'},{...d,language:'en'},{...d,key:'unknown_nl'},{...d,text:d.text+' [extra]'},{...d,text:d.text.replace('[plaats]','[stad]')},{...d,text:d.text+' {{later}}'},{...d,text:d.text.replace('[plaats]','[plaats')}]){
   expect(()=>inspectLegalPreviewFields(draft)).toThrow();
  }
  expect(()=>makeLegalDraftPreview(previewFixture('privacy_notice_nl'),operator,{})).toThrow('template_requires_manual_rewrite');
 });
 it('supports selected clause parameters with no nested substitutions and validates years',()=>{
  const d=previewFixture('object_nda_c06_nl');
  expect(makeLegalDraftPreview(d,operator,{confidentiality_years:3}).text).toBe('Fictieve tekst. 3');
  for(const v of [0,31,2.5,'3'])expect(()=>makeLegalDraftPreview(d,operator,{confidentiality_years:v})).toThrow();
  expect(()=>makeLegalDraftPreview(previewFixture('object_nda_c08_nl'),operator,{bespoke_clause:'[missing]'})).toThrow();
  expect(makeLegalDraftPreview(previewFixture('object_nda_c01_nl'),operator,{}).status).toBe('preview_only');
 });
 it('requires mandate role, finite period, valid explicit date and scope, with no silent defaults',()=>{
  const d=previewFixture('seller_mandate_nl');
  const v={seller_identity:'Fictieve Verkoper BV',mandate_scope:'Fictief object en verkoopomvang',brokerage_role:'kopersbemiddeling',channels:'Besloten platform',publication_days:45,start_mode:'publicatie',exceptions:'Bestaande relaties uitgezonderd',publication_deadline:'2027-01-31',audience:'Geselecteerde relaties',location_visibility:'Alleen regio',media_nda_scope:'Geen huurdersgegevens'};
  const p=makeLegalDraftPreview(d,operator,v);
  expect(p.text).toContain('kopersbemiddeling | Besloten platform | 45 dagen | eerste vrijgegeven publicatie');
  expect(p.text).toContain('31-01-2027');
  for(const change of [{brokerage_role:'beide'},{publication_days:0},{publication_deadline:'2027-02-30'},{publication_deadline:null},{start_mode:'automatisch'},{exceptions:''}])expect(()=>makeLegalDraftPreview(d,operator,{...v,...change})).toThrow();
 });
});
