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

import {readLegalPreviewCommercialSource,makeBuyerFeeDossierPreview} from './legalDraftBundleDossierPreview';
import type {BrokerageClient,BrokerageSummary,BrokerageRevision} from './brokerageRegisterContract';
describe('read-only legal dossier preview binding',()=>{
 const uid=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const objectId=uid(1),streamId=uid(2),payerId=uid(3),sellerId=uid(4);
 const selection={objectId,streamId,payerId,expectedRevision:1,side:'koper'};
 const role={objectId,revision:1,proposedSide:'koper',sellerId,changeReason:'Fictieve rol',status:'concept'};
 const summary:BrokerageSummary={id:streamId,object_id:objectId,payer_id:payerId,payer_side:'koper',revision:1,status:'concept',gross_cents:570000,bito_share_bp:10000};
 const row:BrokerageRevision={stream_id:streamId,revision:1,status:'concept',basis_kind:'bod',basis_cents:28500000,basis_description:'Fictief bod',rate_bp:200,fixed_cents:null,gross_cents:570000,bito_share_bp:10000,partner_allocations:[],bid_id:uid(5),deal_id:null,exact_terms:null,evidence_reference:null,change_reason:'Fictieve afspraak',created_by:uid(6),created_at:'2026-01-01T10:00:00Z'};
 const signal=()=>new AbortController().signal;
 const makeClient=(items:BrokerageSummary[]=[summary],history:BrokerageRevision[]=[row],second=items)=>{
  let reads=0;
  return vi.fn<BrokerageClient>(async c=>{
   if(c.actie==='lezen')return {actie:'lezen',objectId,items:++reads===1?items:second};
   if(c.actie==='historie')return {actie:'historie',objectId,streamId,items:history};
   throw Error('Unexpected write');
  });
 };
 it('reads current list, exact history and current list without writes; separates a bid forecast from agreed terms',async()=>{
  const client=makeClient();
  const result=await readLegalPreviewCommercialSource(client,selection,role,signal());
  expect(result).toMatchObject({status:'proposal_only',feeBp:200,forecastBasisKind:'bod',forecastBasisCents:28500000,forecastGrossCents:570000,commercialRevision:1,roleRevision:1});
  expect(client.mock.calls.map(([c])=>c.actie)).toEqual(['lezen','historie','lezen']);
  const terms={transaction_scope:'Fictief object, directe koop',buyer_work:'Introductie',fee_basis:'Uiteindelijke overeengekomen koopsom',payment:'Na levering'};
  const p=await makeBuyerFeeDossierPreview({client:makeClient(),selection,role,draft:previewFixture('buyer_fee_nl'),operator,terms,signal:signal()});
  expect(p.text).toContain('2,00 | Uiteindelijke overeengekomen koopsom');
  expect(p.text).not.toContain('285000');
  expect(p.status).toBe('preview_only');expect(p.source.status).toBe('proposal_only');
  await expect(makeBuyerFeeDossierPreview({client:makeClient(),selection,role,draft:previewFixture('buyer_fee_nl'),operator,terms:{...terms,fee_bp:100},signal:signal()})).rejects.toThrow();
 });
 it('rejects wrong object, payer, revision and opposing or unknown role before using data',async()=>{
  for(const s of [{...selection,objectId:uid(9)},{...selection,payerId:uid(9)},{...selection,expectedRevision:2},{...selection,side:'verkoper'}]){
   await expect(readLegalPreviewCommercialSource(makeClient(),s,role,signal())).rejects.toThrow();
  }
  for(const r of [{...role,sellerId:payerId},{...role,proposedSide:'onbekend',sellerId:null},{...role,proposedSide:'verkoper'}]){
   await expect(readLegalPreviewCommercialSource(makeClient(),selection,r,signal())).rejects.toThrow();
  }
 });
 it('rejects conflicting side, withdrawn agreement, duplicate payer and stale/mismatched history',async()=>{
  for(const items of [[summary,{...summary,id:uid(7),payer_side:'verkoper' as const,payer_id:sellerId}],[{...summary,status:'ingetrokken' as const}],[summary,{...summary,id:uid(7)}]]){
   await expect(readLegalPreviewCommercialSource(makeClient(items),selection,role,signal())).rejects.toThrow();
  }
  for(const history of [[],[{...row,revision:2}],[{...row,gross_cents:100}],[{...row,rate_bp:100}],[{...row,basis_kind:'maatwerk' as const}]]){
   await expect(readLegalPreviewCommercialSource(makeClient([summary],history),selection,role,signal())).rejects.toThrow();
  }
  await expect(readLegalPreviewCommercialSource(makeClient([summary],[row],[{...summary,revision:2}]),selection,role,signal())).rejects.toThrow();
 });
 it('rejects full pages and cancelled requests, never calls a write port',async()=>{
  const full=Array.from({length:50},(_,i)=>({...summary,id:uid(i+10)}));
  await expect(readLegalPreviewCommercialSource(makeClient(full),selection,role,signal())).rejects.toThrow('incomplete_commercial_inventory');
  const stop=new AbortController();stop.abort();const client=makeClient();
  await expect(readLegalPreviewCommercialSource(client,selection,role,stop.signal)).rejects.toThrow('preview_cancelled');
  expect(client).not.toHaveBeenCalled();
 });
});

import {makeObjectDocumentBundle,objectPreviewInput,proposedPartyCapacity,relationIdentityPatch,partyPreviewRow,type ObjectPreviewPorts,type ObjectPreviewInput,type ObjectPreviewRow,type PartyPreviewRow} from './legalDraftBundleObjectPreview';
describe('combined internal object document generator',()=>{
 const uid=(n:number)=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const objectId=uid(1),sellerId=uid(2),buyerId=uid(3),streamId=uid(4),at='2026-01-01T10:00:00Z';
 const object:ObjectPreviewRow={id:objectId,objectnaam:'Fictief bedrijfsgebouw',adres:'Testlaan 10',postcode:'1234 AB',plaats:'Teststad',verkoper_relatie_id:sellerId,eigenaar_relatie_id:sellerId,is_archived:false,soft_deleted_at:null,updated_at:at};
 const party=(id:string):PartyPreviewRow=>({id,bedrijfsnaam:id===sellerId?'Fictieve Verkoper BV':'Fictieve Koper BV',kvk_nummer:'12345678',vestigingsadres:'Teststraat 1',vestigingspostcode:'1234 AB',vestigingsplaats:'Teststad',vestigingsland:'Nederland',contactpersoon:'CRM-contact',soft_deleted_at:null,updated_at:at});
 const fee={streamId,payerId:buyerId,revision:1,work:'Introductie en begeleiding',basis:'Uiteindelijke overeengekomen koopsom exclusief btw',payment:'Binnen 14 dagen na notariële levering'};
 const input:ObjectPreviewInput={objectId,sellerId,side:'koper',expectedObjectUpdatedAt:at,expectedSellerUpdatedAt:at,transactionScope:'Volledige directe vastgoedkoop',sellerCapacity:'onderneming',buyerCapacity:'onderneming',sellerRepresentative:'Fictieve vertegenwoordiger verkoper',buyerRepresentative:'Fictieve vertegenwoordiger koper',expectedBuyerUpdatedAt:at,fee,mandate:{channels:'Besloten platform',days:45,start:'publicatie',exceptions:'Bestaande relaties uitgezonderd',deadline:'2027-01-31',audience:'Geselecteerde zakelijke relaties',locationVisibility:'Alleen regio',mediaScope:'Geen huurdersgegevens'},clauses:[{key:'c01'},{key:'c03',value:'Informatiememorandum'},{key:'c05',value:'Directie en juridisch adviseur'},{key:'c06',value:'3'}],conceptConfirmed:true};
 const engagement={work:fee.work,exclusivity:'Geen verkoopexclusiviteit',duration:'Vanaf akkoord, drie maanden, schriftelijke beëindiging',reference:'Fictieve opdrachtreferentie',tailMonths:12,existingRelations:'Bestaande relaties uitgezonderd'};
 const sellerInput:ObjectPreviewInput={...input,side:'verkoper',buyerCapacity:undefined,buyerRepresentative:undefined,expectedBuyerUpdatedAt:undefined,fee:{...fee,payerId:sellerId},sellerEngagement:engagement};
 const summary=(side:'koper'|'verkoper'='koper'):BrokerageSummary=>({id:streamId,object_id:objectId,payer_id:side==='koper'?buyerId:sellerId,payer_side:side,revision:1,status:'concept',gross_cents:570000,bito_share_bp:10000});
 const row:BrokerageRevision={stream_id:streamId,revision:1,status:'concept',basis_kind:'bod',basis_cents:28500000,basis_description:'Fictief bod',rate_bp:200,fixed_cents:null,gross_cents:570000,bito_share_bp:10000,partner_allocations:[],bid_id:uid(5),deal_id:null,exact_terms:null,evidence_reference:null,change_reason:'Fictieve afspraak',created_by:uid(6),created_at:at};
 function fixture(side:'koper'|'verkoper'='koper',items=[summary(side)],history=[row]){
  const objectRead=vi.fn<ObjectPreviewPorts['object']>().mockResolvedValue(object);
  const partyRead=vi.fn<ObjectPreviewPorts['party']>(async id=>party(id));
  const profileRead=vi.fn<ObjectPreviewPorts['operator']>(async c=>{expect(c.actie).toBe('lezen');return {status:'concept_only',profile:operator};});
  const brokerage=vi.fn<BrokerageClient>(async c=>{
   if(c.actie==='lezen')return {actie:'lezen',objectId,items};
   if(c.actie==='historie')return {actie:'historie',objectId,streamId,items:history};
   throw Error('Unexpected write');
  });
  const request=vi.fn<ObjectPreviewPorts['templates']['request']>(async c=>{
   expect(c.actie).toBe('lezen');const d=previewFixture(c.key as LegalPreviewKey);return {key:c.key,concept:{...d,text:d.text+(c.key==='buyer_fee_nl'?' en de in het akkoordscherm geïdentificeerde zakelijke koper, vertegenwoordigd door de daar genoemde bevoegde persoon, hierna Koper.':'')} as any,beoordeeld:false,laatsteVersie:null};
  });
  return {ports:{object:objectRead,party:partyRead,brokerage,operator:profileRead,templates:{request}} satisfies ObjectPreviewPorts,objectRead,partyRead,profileRead,brokerage,request};
 }
 const signal=()=>new AbortController().signal;
 it('reads complete current sources twice and renders only the selected buyer-side documents',async()=>{
  const f=fixture(),p=await makeObjectDocumentBundle(f.ports,input,signal());
  expect(p.status).toBe('preview_only');expect(p.roleStatus).toBe('uitsluitend_conceptkeuze');
  expect(p.documents.map(d=>d.key)).toEqual(['seller_mandate_nl','buyer_fee_nl','object_nda_c01_nl','object_nda_c03_nl','object_nda_c05_nl','object_nda_c06_nl']);
  expect(p.buyerIdentity).toContain('Fictieve Koper BV');
  expect(p.sellerIdentity).toContain('Fictieve Verkoper BV');
  expect(p.documents[0].text).toContain('kopersbemiddeling | Besloten platform | 45 dagen');
  expect(p.documents[1].text).toContain('2,00 | Uiteindelijke overeengekomen koopsom exclusief btw');
  expect(p.documents.every(d=>!d.text.match(/[\[\]{}]/)&&d.status==='preview_only'&&d.operatorRevision===3)).toBe(true);
  expect(p.documents.map(d=>d.text).join(' ')).not.toContain('285000');
  expect(p.forecast).toEqual({basis:'bod',basisCents:28500000,grossCents:570000});
  expect(f.brokerage.mock.calls.map(([c])=>c.actie)).toEqual(['lezen','historie','lezen','historie']);
  expect(f.objectRead).toHaveBeenCalledTimes(2);expect(f.partyRead).toHaveBeenCalledTimes(4);expect(f.profileRead).toHaveBeenCalledTimes(2);expect(f.request).toHaveBeenCalledTimes(12);
 });
 it('renders seller engagement separately from publication consent and fee, never buyer fee on seller side',async()=>{
  const p=await makeObjectDocumentBundle(fixture('verkoper').ports,sellerInput,signal());
  expect(p.documents.map(d=>d.key).slice(0,3)).toEqual(['seller_mandate_nl','seller_engagement_nl','seller_fee_nl']);
  expect(p.documents.find(d=>d.key==='seller_fee_nl')?.text).toContain('12 maanden');
  expect(p.documents.find(d=>d.key==='seller_engagement_nl')?.text).toContain('Geen verkoopexclusiviteit');
  expect(p.documents.find(d=>d.key==='buyer_fee_nl')).toBeUndefined();expect(p.buyerIdentity).toBeNull();
 });
 it('can render only publication consent without inventing a buyer or a commercial registration',async()=>{
  const f=fixture('koper',[],[]);
  const p=await makeObjectDocumentBundle(f.ports,{...input,fee:undefined,buyerCapacity:undefined,buyerRepresentative:undefined,expectedBuyerUpdatedAt:undefined,clauses:[]},signal());
  expect(p.documents.map(d=>d.key)).toEqual(['seller_mandate_nl']);expect(p.forecast).toBeNull();expect(p.buyerIdentity).toBeNull();
  expect(f.brokerage.mock.calls.map(([c])=>c.actie)).toEqual(['lezen','lezen']);
 });
 it('denies conflicting sides, withdrawn, wrong payer, stale and unsupported commercial registration',async()=>{
  const other={...summary('verkoper'),id:uid(9)};
  for(const f of [fixture('koper',[summary(),other]),fixture('koper',[{...summary(),status:'ingetrokken'}]),fixture('koper',[{...summary(),revision:2}]),fixture('koper',[summary()],[{...row,rate_bp:100}]),fixture('koper',[summary()],[{...row,basis_kind:'maatwerk'}])]){
   await expect(makeObjectDocumentBundle(f.ports,input,signal())).rejects.toThrow();
  }
  await expect(makeObjectDocumentBundle(fixture().ports,{...input,sellerId:buyerId},signal())).rejects.toThrow();
  await expect(makeObjectDocumentBundle(fixture('verkoper').ports,{...sellerInput,sellerEngagement:undefined},signal())).rejects.toThrow();
  await expect(makeObjectDocumentBundle(fixture('verkoper').ports,{...sellerInput,sellerEngagement:{...engagement,work:'Other scope'}},signal())).rejects.toThrow();
 });
 it('rejects missing identity, stale object, absent draft, unexpected approval and changed profile during generation',async()=>{
  const f=fixture();f.partyRead.mockResolvedValueOnce({...party(sellerId),kvk_nummer:null});
  await expect(makeObjectDocumentBundle(f.ports,input,signal())).rejects.toThrow();
  const g=fixture();g.objectRead.mockResolvedValueOnce({...object,updated_at:'changed'});
  await expect(makeObjectDocumentBundle(g.ports,input,signal())).rejects.toThrow('seller_object_scope_mismatch');
  const h=fixture();h.request.mockImplementationOnce(async c=>({key:c.key,concept:null,beoordeeld:false,laatsteVersie:null}));
  await expect(makeObjectDocumentBundle(h.ports,input,signal())).rejects.toThrow('unapproved_concept_required');
  const i=fixture();i.request.mockImplementationOnce(async c=>({key:c.key,concept:previewFixture(c.key as LegalPreviewKey) as any,beoordeeld:true,laatsteVersie:null}));
  await expect(makeObjectDocumentBundle(i.ports,input,signal())).rejects.toThrow('unapproved_concept_required');
  const j=fixture();j.profileRead.mockResolvedValueOnce({status:'concept_only',profile:operator}).mockResolvedValueOnce({status:'concept_only',profile:{...operator,revision:4}});
  await expect(makeObjectDocumentBundle(j.ports,input,signal())).rejects.toThrow('dossier_sources_changed');
 });
 it('supplements only genuinely missing CRM identity fields without changing source records',async()=>{
  const f=fixture();
  const seller={...party(sellerId),kvk_nummer:null};
  const buyer={...party(buyerId),vestigingsadres:null,vestigingsplaats:''};
  f.partyRead.mockImplementation(async id=>id===sellerId?seller:buyer);
  const x={...input,sellerSupplement:{kvk_nummer:'87654321'},buyerSupplement:{vestigingsadres:'Aanvullende teststraat 4',vestigingsplaats:'Aanvullende teststad'}};
  const p=await makeObjectDocumentBundle(f.ports,x,signal());
  expect(p.sellerIdentity).toContain('87654321');expect(p.buyerIdentity).toContain('Aanvullende teststraat 4');
  expect(p.identitySupplementFields).toEqual({seller:['kvk_nummer'],buyer:['vestigingsadres','vestigingsplaats']});
  expect(seller.kvk_nummer).toBeNull();expect(buyer.vestigingsadres).toBeNull();
  await expect(makeObjectDocumentBundle(f.ports,{...x,sellerSupplement:{kvk_nummer:'87654321',vestigingsadres:'Ongeoorloofde vervanging'}},signal())).rejects.toThrow('missing_or_unexpected_identity_supplement');
  await expect(makeObjectDocumentBundle(f.ports,{...x,buyerSupplement:{vestigingsadres:'Teststraat 4'}},signal())).rejects.toThrow('missing_or_unexpected_identity_supplement');
  await expect(makeObjectDocumentBundle(f.ports,{...x,expectedBuyerUpdatedAt:'stale'},signal())).rejects.toThrow('buyer_identity_mismatch');
 });
 it('renders private sellers and buyers without KvK and explicitly marks consumer proposals for additional review',async()=>{
  const f=fixture();
  const seller={...party(sellerId),bedrijfsnaam:'CRM label verkoper',kvk_nummer:null};
  const buyer={...party(buyerId),bedrijfsnaam:'CRM label koper',kvk_nummer:null,vestigingsadres:null,vestigingsplaats:null};
  f.partyRead.mockImplementation(async id=>id===sellerId?seller:buyer);
  const x={...input,sellerCapacity:'consument',buyerCapacity:'natuurlijk_persoon_zakelijk',sellerRepresentative:'Fictieve Particuliere Verkoper',buyerRepresentative:'Fictieve Particuliere Belegger',buyerSupplement:{vestigingsadres:'Fictief woonadres 4',vestigingsplaats:'Fictieve woonplaats'}};
  const p=await makeObjectDocumentBundle(f.ports,x,signal());
  expect(p.sellerIdentity).toContain('Fictieve Particuliere Verkoper, natuurlijke persoon, handelend in privé');
  expect(p.buyerIdentity).toContain('Fictieve Particuliere Belegger, natuurlijke persoon, handelend in eigen naam voor zakelijke doeleinden');
  expect(p.sellerIdentity).not.toContain('KvK');expect(p.buyerIdentity).not.toContain('KvK');
  expect(p.needsConsumerReview).toBe(true);expect(p.consumerNotice).toContain('Niet gebruiken voor ondertekening');
  expect(p.documents.find(d=>d.key==='buyer_fee_nl')?.text).toContain(p.buyerIdentity!);
  expect(p.documents.find(d=>d.key==='buyer_fee_nl')?.sourceText).toContain('zakelijke koper');
  expect(p.documents.find(d=>d.key==='buyer_fee_nl')?.text).not.toContain('in het akkoordscherm geïdentificeerde zakelijke koper');
  expect(p.identitySupplementFields).toEqual({seller:[],buyer:['vestigingsadres','vestigingsplaats']});
  await expect(makeObjectDocumentBundle(f.ports,{...x,sellerSupplement:{kvk_nummer:'12345678'}},signal())).rejects.toThrow('missing_or_unexpected_identity_supplement');
  const g=fixture('verkoper');
  g.partyRead.mockResolvedValue(seller);
  const q=await makeObjectDocumentBundle(g.ports,{...sellerInput,sellerCapacity:'consument',sellerRepresentative:'Fictieve Particuliere Verkoper'},signal());
  expect(q.documents.map(d=>d.key).slice(0,3)).toEqual(['seller_mandate_nl','seller_engagement_nl','seller_fee_nl']);
  expect(q.needsConsumerReview).toBe(true);expect(q.sellerIdentity).not.toContain('KvK');
  for(const d of q.documents.slice(0,3))expect(d.text).toContain('Fictieve Particuliere Verkoper');
  const k=fixture();k.partyRead.mockImplementation(async id=>({...party(id),kvk_nummer:null}));
  const z=await makeObjectDocumentBundle(k.ports,{...input,sellerCapacity:'natuurlijk_persoon_zakelijk',buyerCapacity:'consument'},signal());
  expect(z.needsConsumerReview).toBe(true);expect(z.documents.find(d=>d.key==='buyer_fee_nl')?.text).toContain('handelend in privé');
 });
 it('requires explicit capacity, prevents missing business KvK and blocks unexpected buyer source wording',async()=>{
  await expect(makeObjectDocumentBundle(fixture().ports,{...input,sellerCapacity:undefined},signal())).rejects.toThrow();
  const f=fixture();f.partyRead.mockImplementation(async id=>({...party(id),kvk_nummer:null}));
  await expect(makeObjectDocumentBundle(f.ports,input,signal())).rejects.toThrow();
  const g=fixture();g.request.mockImplementation(async c=>({key:c.key,concept:previewFixture(c.key as LegalPreviewKey) as any,beoordeeld:false,laatsteVersie:null}));
  await expect(makeObjectDocumentBundle(g.ports,input,signal())).rejects.toThrow('buyer_identity_anchor_changed');
 });
 it('renders two-stage payment in both fee concepts, explicitly replacing the incompatible delivery-only trigger',async()=>{
  const plan={firstPercent:30,signingDays:0,deliveryDays:14,noDelivery:'terugbetalen' as const};
  const text=splitPaymentText(plan);
  expect(text).toContain('30%');expect(text).toContain('70%');expect(text).toContain('binnen 14 kalenderdagen na notariële levering');
  const sourceTrigger='De succesvergoeding is uitsluitend verschuldigd bij succesvolle voltooiing van de concreet door Bemiddelaar aangebrachte transactie; bij een directe vastgoedkoop is dat de notariële levering.';
  const sourceFailure='Zonder geslaagde transactie is geen succesfee verschuldigd, behoudens een afzonderlijk overeengekomen en rechtsgeldige regeling.';
  for(const [side,x,key] of [['koper',input,'buyer_fee_nl'],['verkoper',sellerInput,'seller_fee_nl']] as const){
   const f=fixture(side);
   f.request.mockImplementation(async c=>{
    const d=previewFixture(c.key as LegalPreviewKey);
    return {key:c.key,concept:{...d,text:d.text+(c.key==='buyer_fee_nl'?' en de in het akkoordscherm geïdentificeerde zakelijke koper, vertegenwoordigd door de daar genoemde bevoegde persoon, hierna Koper.':'')+(c.key===key?' '+sourceTrigger+' '+sourceFailure:'')} as any,beoordeeld:false,laatsteVersie:null};
   });
   const p=await makeObjectDocumentBundle(f.ports,{...x,fee:{...x.fee!,payment:text,splitPayment:plan}},signal());
   const d=p.documents.find(d=>d.key===key)!;
   expect(p.paymentVariantReview).toBe(true);
   expect(d.text).toContain('In afwijking van de standaardregeling');
   expect(d.text).toContain(text);
   expect(d.text).toContain('wordt de eerste termijn terugbetaald');
   expect(d.text).not.toContain(sourceTrigger);
   expect(d.sourceText).toContain(sourceTrigger);
   expect(d.sourceText).toContain(sourceFailure);
  }
  await expect(makeObjectDocumentBundle(fixture().ports,{...input,fee:{...fee,payment:text,splitPayment:plan}},signal())).rejects.toThrow('payment_variant_source_changed');
  await expect(makeObjectDocumentBundle(fixture().ports,{...input,fee:{...fee,payment:DEFAULT_PAYMENT,splitPayment:plan}},signal())).rejects.toThrow();
  for(const p of [{...plan,firstPercent:100},{...plan,firstPercent:0},{...plan,firstPercent:30.5},{...plan,signingDays:-1},{...plan,deliveryDays:0},{...plan,noDelivery:'maatwerk'},{...plan,noDeliveryTerms:'Unexpected'}])expect(()=>splitPaymentText(p)).toThrow();
  expect(splitNoDeliveryText({...plan,noDelivery:'maatwerk',noDeliveryTerms:'Afzonderlijk te beoordelen regeling'})).toContain('Afzonderlijk te beoordelen regeling');
 });
 it('renders 100% at signing on either fee side without a second instalment, and requires explicit non-delivery terms',async()=>{
  const plan={noDelivery:'terugbetalen' as const};
  const sourceTrigger='De succesvergoeding is uitsluitend verschuldigd bij succesvolle voltooiing van de concreet door Bemiddelaar aangebrachte transactie; bij een directe vastgoedkoop is dat de notariële levering.';
  const sourceFailure='Zonder geslaagde transactie is geen succesfee verschuldigd, behoudens een afzonderlijk overeengekomen en rechtsgeldige regeling.';
  for(const [side,x,key] of [['koper',input,'buyer_fee_nl'],['verkoper',sellerInput,'seller_fee_nl']] as const){
   const f=fixture(side);
   f.request.mockImplementation(async c=>{
    const d=previewFixture(c.key as LegalPreviewKey);
    return {key:c.key,concept:{...d,text:d.text+(c.key==='buyer_fee_nl'?' en de in het akkoordscherm geïdentificeerde zakelijke koper, vertegenwoordigd door de daar genoemde bevoegde persoon, hierna Koper.':'')+(c.key===key?' '+sourceTrigger+' '+sourceFailure:'')} as any,beoordeeld:false,laatsteVersie:null};
   });
   const p=await makeObjectDocumentBundle(f.ports,{...x,fee:{...x.fee!,payment:FULL_SIGNING_PAYMENT,fullSigningPayment:plan}},signal());
   const d=p.documents.find(d=>d.key===key)!;
   expect(p.paymentVariantReview).toBe(true);
   expect(p.paymentVariant).toBe('full_signing');
   expect(d.text).toContain(FULL_SIGNING_PAYMENT);
   expect(d.text).toContain('wordt de volledige betaalde vergoeding terugbetaald');
   expect(d.text).not.toContain('resterende 0%');
   expect(d.text).not.toContain(sourceTrigger);
   expect(d.sourceText).toContain(sourceTrigger);
  }
  for(const p of [{},{noDelivery:'maatwerk'},{noDelivery:'terugbetalen',noDeliveryTerms:'Onverwacht'},{...plan,firstPercent:100}])expect(fullSigningPaymentSchema.safeParse(p).success).toBe(false);
  expect(fullSigningPaymentSchema.safeParse({noDelivery:'maatwerk',noDeliveryTerms:'Afzonderlijk te beoordelen regeling'}).success).toBe(true);
  await expect(makeObjectDocumentBundle(fixture().ports,{...input,fee:{...fee,payment:DEFAULT_PAYMENT,fullSigningPayment:plan}},signal())).rejects.toThrow();
  await expect(makeObjectDocumentBundle(fixture().ports,{...input,fee:{...fee,payment:FULL_SIGNING_PAYMENT,fullSigningPayment:plan,splitPayment:{firstPercent:30,signingDays:0,deliveryDays:14,noDelivery:'terugbetalen'}}},signal())).rejects.toThrow();
  expect(()=>applyFullSigningPaymentVariant('Changed source',plan)).toThrow('payment_variant_source_changed');
 });
 it('requires exact current commercial text to be reviewed before substituting proposed defaults',async()=>{
  const exact='Afwijkende fictieve betalingsafspraak';
  const f=fixture('koper',[summary()],[{...row,exact_terms:exact}]);
  await expect(makeObjectDocumentBundle(f.ports,input,signal())).rejects.toThrow('commercial_terms_not_confirmed');
  await expect(makeObjectDocumentBundle(f.ports,{...input,fee:{...fee,reviewedExactTerms:'Oude afspraak'}},signal())).rejects.toThrow('commercial_terms_not_confirmed');
  const p=await makeObjectDocumentBundle(f.ports,{...input,fee:{...fee,reviewedExactTerms:exact}},signal());
  expect(p.status).toBe('preview_only');
 });
 it('provides clear field errors and safe defaults without inventing transaction terms',async()=>{
  expect(proposedObjectDefaults.payment).toBe(DEFAULT_PAYMENT);
  expect(DEFAULT_PAYMENT).toContain('14 kalenderdagen');
  expect(proposedObjectDefaults.basis).toContain('uiteindelijke overeengekomen koopsom');
  expect(()=>applySplitPaymentVariant('Changed source', {firstPercent:30,signingDays:0,deliveryDays:14,noDelivery:'terugbetalen'})).toThrow('payment_variant_source_changed');
  const invalid=objectPreviewInput.safeParse({...input,mandate:{...input.mandate,deadline:''}});
  expect(invalid.success).toBe(false);
  if(!invalid.success)expect(describeObjectPreviewError(invalid.error)).toContain('uiterste publicatiedatum');
  expect(describeObjectPreviewError(Error('private trace with sensitive data'))).not.toContain('private trace');
 });

 it('handles the real revision-one template structures with a synthetic private owner, company buyer and single-flight document reads',async()=>{
  // Generic approved-for-import source texts only; no real relation, object,
  // user, credential or address data. Fixture mirrors the actual failed path.
  const source=[{"key":"buyer_fee_nl","kind":"buyer_fee","language":"nl","title":"Koperfee-overeenkomst","text":"1. Partijen en transactie\n\n[Volledige juridische naam achter Bito Vastgoed], handelend onder de naam Bito Vastgoed, [adres en KvK], hierna Bemiddelaar, en de in het akkoordscherm geïdentificeerde zakelijke koper, vertegenwoordigd door de daar genoemde bevoegde persoon, hierna Koper, komen het volgende overeen voor [object/project, transactieomvang en publicatierevisie].\n\n2. Opdracht en rol\n\nKoper verstrekt Bemiddelaar voor deze concrete propositie een opdracht tot kopersbemiddeling. Bemiddelaar behartigt uitsluitend de belangen van Koper bij [afgesproken werkzaamheden, waaronder introductie, onderzoek, onderhandeling en begeleiding]. De verkoper is geen opdrachtgever van Bemiddelaar voor deze transactie; diens eventuele toestemming tot publicatie is geen opdracht om zijn verkoopbelangen te behartigen. Bemiddelaar aanvaardt geen tegenstrijdige opdracht van de verkoper en ontvangt geen verkoperscourtage voor deze transactie. Bemiddelaar is niet de eigenaar, financier of garant van de transactie. Koper verricht zelfstandig passend onderzoek. Bemiddelaar meldt relevante belangenconflicten; bij onverenigbare verplichtingen worden werkzaamheden opgeschort totdat een rechtmatige oplossing is vastgesteld.\n\n3. Vergoeding en grondslag\n\nDe overeengekomen succesvergoeding bedraagt [exact percentage] procent, te vermeerderen met de toepasselijke btw, over [exact omschreven overeengekomen koopsom / grondslag]. Bij een rechtstreekse vastgoedkoop is de grondslag de uiteindelijke overeengekomen koopsom, exclusief btw, overdrachtsbelasting en afzonderlijke kosten koper, tenzij partijen uitdrukkelijk schriftelijk een andere grondslag overeenkomen. Het toepasselijke percentage en de grondslag worden per propositie vooraf expliciet vastgelegd. Een afwijkend percentage, vaste vergoeding, aandelen- of portefeuilleverkoop, uitgestelde prijscomponent of andere grondslag vereist een uitdrukkelijke schriftelijke afspraak. Er ontstaat geen extra vergoeding uitsluitend door toegang, download, interesse of bod.\n\n4. Verschuldigdheid en betaling\n\nDe succesvergoeding is uitsluitend verschuldigd bij succesvolle voltooiing van de concreet door Bemiddelaar aangebrachte transactie; bij een directe vastgoedkoop is dat de notariële levering. Betaling vindt plaats op basis van de factuur op [overeengekomen betalingsmoment en termijn]. Voor andere transactievormen worden trigger, opeisbaarheid, factuurtermijn en betalingswijze expliciet omschreven. Zonder geslaagde transactie is geen succesfee verschuldigd, behoudens een afzonderlijk overeengekomen en rechtsgeldige regeling.\n\n5. Partners en aankoopentiteit\n\nIndien Koper met partners of een SPV aankoopt, maken partijen vóór contractering schriftelijk duidelijk wie de contractspartij, aankoopentiteit en betalingsplichtige is. Een niet-instemmende derde is niet automatisch betalingsplichtig. Voor deze transactie wordt uitsluitend aan de koperszijde courtage bedongen door Bemiddelaar. Een eventuele verdeling van die vergoeding met een samenwerkingspartner leidt niet tot een tweede courtageverplichting voor de verkoper. Aantoonbaar bestaande introducties of relaties worden vooraf gemeld en beoordeeld.\n\n6. Digitaal akkoord en geldigheid\n\nKoper ziet vóór akkoord de volledige tekst, propositie, versie, bemiddelingsrol, werkzaamheden, exacte vergoeding en grondslag. De opdracht en fee gelden uitsluitend voor deze propositie en de uitdrukkelijk beschreven transactieomvang. Koper verklaart bevoegd te zijn en gaat uitdrukkelijk akkoord. De versie, teksthash, identiteit en servertijd worden vastgelegd. Materiële wijzigingen vereisen nieuw akkoord. Nederlands recht is van toepassing; de wettelijk bevoegde rechter behandelt geschillen tenzij geldig anders overeengekomen.","revision":1},{"key":"object_nda_c01_nl","kind":"object_nda_clause","language":"nl","title":"Rechtstreeks contact beperken","text":"De Ontvanger neemt over deze propositie geen rechtstreeks contact op met verkoper, eigenaar, huurders, beheerder of vertegenwoordigers zonder voorafgaande schriftelijke afstemming met Verstrekker. Toegestaan onafhankelijk onderzoek en aantoonbaar bestaande contacten blijven onverlet, binnen de grenzen van de algemene NDA.","revision":1},{"key":"object_nda_c02_nl","kind":"object_nda_clause","language":"nl","title":"Bezichtiging op afspraak","text":"Bezichtigingen vinden uitsluitend plaats op een door Verstrekker of verkoper bevestigde afspraak. De Ontvanger betreedt geen locatie of huurdersruimte zonder toestemming.","revision":1},{"key":"seller_mandate_nl","kind":"seller_mandate","language":"nl","title":"Exclusieve publicatietoestemming verkoper","text":"1. Partijen en omvang\n\n[Juridische naam verkoper, KvK, adres en bevoegde vertegenwoordiger] (Verkoper) verleent [juridische naam achter Bito Vastgoed, KvK, adres] (Exploitant) toestemming om de informatie over [object, eigendom, adres en verkoopomvang] binnen de hierna overeengekomen grenzen op Bito Connect te presenteren. Verkoper bevestigt bevoegd te zijn tot het verstrekken van informatie en toestemming. Deze toestemming is op zichzelf geen opdracht tot verkoopbemiddeling, verkoopadvies, onderhandelen of vertegenwoordiging van Verkoper.\n\n2. Bemiddelingsrol\n\nVoor de propositie geldt [kopersbemiddeling / verkopersbemiddeling; één keuze]. Bij kopersbemiddeling biedt Verkoper kosteloos aan, verstrekt geen verkoopopdracht en is geen courtage aan Exploitant verschuldigd. Exploitant kan uitsluitend na een afzonderlijke opdracht van een koper diens belangen behartigen. Verkoper blijft verantwoordelijk voor eigen verkoopbeslissingen en kan eigen adviseurs inschakelen. Bij verkopersbemiddeling geldt daarnaast een afzonderlijke verkoopbemiddelingsopdracht met een afzonderlijke verkoperscourtageafspraak. Exploitant aanvaardt dan geen kopersbemiddelingsopdracht en brengt de koper geen courtage in rekening voor deze transactie. De overeengekomen rol wordt aan betrokken partijen duidelijk gemaakt. De feitelijke werkzaamheden moeten hiermee overeenstemmen; bij strijdigheid worden werkzaamheden en publicatie opgeschort en de afspraken herbeoordeeld.\n\n3. Exclusiviteit en looptijd\n\nDe exclusiviteit betreft uitsluitend publicatie op [afgesproken distributiekanalen] gedurende [overeengekomen duur; uitgangspunt 45 dagen] vanaf [overeengekomen startwijze; uitgangspunt eerste vrijgegeven publicatie]. Zij is geen algemene verkoopexclusiviteit of verplichting om via Exploitant te verkopen. Bestaande relaties, eigen verkooprechten, reeds lopende trajecten en overige uitzonderingen: [exacte uitzonderingen]. Uiterste publicatiedatum: [datum of expliciet geen]. Verlenging vereist nieuw akkoord; geen stilzwijgende verlenging. Zonder exclusieve publicatietoestemming vindt geen publicatie op Bito Connect plaats.\n\n4. Informatie en publicatiegrenzen\n\nDoelgroep: [besloten / geselecteerde relaties of accounts]; zichtbaarheid locatie: [overeengekomen niveau]; toegestane foto's, documenten en aanvullende NDA: [specificatie]. Exploitant presenteert uitsluitend binnen deze grenzen en deelt geen vertrouwelijke stukken of persoonsgegevens onnodig. Verkoper verklaart dat de verstrekte gegevens naar beste weten juist en niet misleidend zijn, meldt bekende materiële onjuistheden en informeert Exploitant bij relevante wijzigingen. Dit vervangt geen zelfstandig onderzoek door de koper. Wijzigingen in omvang of toestemming worden afzonderlijk bevestigd.\n\n5. Vergoeding en nawerking\n\nAan deze publicatietoestemming is geen afzonderlijke succesvergoeding, intrekkingsvergoeding of algemene betalingsverplichting verbonden. Bij verkopersbemiddeling worden vergoeding, betaler, grondslag, verschuldigdheid en eventuele nawerking afzonderlijk overeengekomen. Bij kopersbemiddeling ontstaat op grond van deze toestemming geen verkoperscourtage, ook niet bij een latere verkoop. Eventuele nawerking van 12 maanden voor concreet geïntroduceerde partijen geldt uitsluitend indien en voor zover een afzonderlijke toepasselijke commerciële overeenkomst dit rechtsgeldig bepaalt. De afzonderlijke NDA en haar omzeilingsbescherming blijven onverlet.\n\n6. Intrekking en beëindiging\n\nVerkoper kan toestemming schriftelijk intrekken. Exploitant stopt verdere toegang en verspreiding zodra intrekking effectief is; reeds ontvangen informatie blijft onder de toepasselijke geheimhouding. Bestaande rechtmatige verplichtingen uit afzonderlijke overeenkomsten blijven onverlet. Een rolwijziging vereist nieuwe schriftelijke afspraken, beoordeling van eerder ontstane rechten en belangenconflicten, en herbeoordeling van publicatietoestemming vóór hervatting. Geen nieuwe publicatie zonder gecontroleerd akkoord. Nederlands recht; wettelijk bevoegde rechter.","revision":1}];
  const f=fixture();
  const seller={...party(sellerId),bedrijfsnaam:'',contactpersoon:'Fictieve particuliere eigenaar',kvk_nummer:null,vestigingsadres:null,vestigingspostcode:null,vestigingsplaats:null,vestigingsland:null};
  const buyer={...party(buyerId),contactpersoon:'Fictieve vertegenwoordiger',kvk_nummer:null,vestigingsadres:null,vestigingspostcode:null,vestigingsplaats:null,vestigingsland:null};
  f.partyRead.mockImplementation(async id=>id===sellerId?seller:buyer);
  let inFlight=0,max=0,calls=0;
  f.request.mockImplementation(async c=>{
   expect(c.actie).toBe('lezen');calls++;
   inFlight++;max=Math.max(max,inFlight);
   try{
    await new Promise<void>(resolve=>setTimeout(resolve,1));
    if(calls===1)throw Error('template_read_temporary');
    const d=source.find(d=>d.key===c.key);
    if(!d)throw Error('Unexpected source');
    return {key:c.key,concept:d as any,beoordeeld:false,laatsteVersie:null};
   }finally{inFlight--;}
  });
  const result=await makeObjectDocumentBundle(f.ports,{...input,sellerCapacity:'consument',sellerRepresentative:'Fictieve particuliere eigenaar',sellerSupplement:{vestigingsadres:'Fictief adres 1',vestigingsplaats:'Fictieve plaats'},buyerRepresentative:'Fictieve vertegenwoordiger',buyerSupplement:{kvk_nummer:'12345678',vestigingsadres:'Fictief adres 2',vestigingsplaats:'Fictieve plaats'},clauses:[{key:'c01'},{key:'c02'}],fee:{...fee,payment:DEFAULT_PAYMENT}},signal());
  expect(max).toBe(1);expect(calls).toBe(9);
  expect(result.documents.map(d=>d.key)).toEqual(['seller_mandate_nl','buyer_fee_nl','object_nda_c01_nl','object_nda_c02_nl']);
  expect(result.sellerIdentity).toContain('Fictieve particuliere eigenaar');
  expect(result.sellerIdentity).not.toContain('KvK');
  expect(result.buyerIdentity).toContain('Fictieve vertegenwoordiger');
  expect(result.documents.every(d=>!(/[\[\]{}]/u.test(d.text)))).toBe(true);
  expect(result.documents[1].text).toContain('Binnen 14 kalenderdagen');
  expect(result.documents[1].text).toContain('2,00 procent');
  expect(result.needsConsumerReview).toBe(true);
 });
 it('does not retry a non-temporary template failure, and gives a technical rather than a misleading input message',async()=>{
  const f=fixture();
  f.request.mockRejectedValue(Error('Templatebeheer niet beschikbaar'));
  await expect(makeObjectDocumentBundle(f.ports,input,signal())).rejects.toThrow('Templatebeheer niet beschikbaar');
  expect(f.request).toHaveBeenCalledTimes(1);
  expect(describeObjectPreviewError(Error('template_read_temporary'))).toContain('tijdelijk overbelast');
  expect(describeObjectPreviewError(Error('Templatebeheer niet beschikbaar'))).toContain('Dit is geen fout in de ingevulde velden');
 });
 it('uses only stored capacity or a nonbinding business suggestion and saves only explicitly provided missing fields',()=>{
  const existing={...party(sellerId),juridische_hoedanigheid:null};
  expect(proposedPartyCapacity(existing)).toBe('onderneming');
  expect(proposedPartyCapacity({...existing,bedrijfsnaam:'',kvk_nummer:null})).toBe('');
  expect(proposedPartyCapacity({...existing,juridische_hoedanigheid:'natuurlijk_persoon_zakelijk'})).toBe('natuurlijk_persoon_zakelijk');
  expect(proposedPartyCapacity({...existing,juridische_hoedanigheid:'consument'})).toBe('consument');
  const incomplete={...existing,kvk_nummer:null,vestigingsadres:null,vestigingsplaats:null};
  expect(relationIdentityPatch(incomplete,'onderneming',{kvk_nummer:'12345678',vestigingsadres:'Fictieve straat 1',vestigingsplaats:'Fictieve plaats'})).toEqual({juridischeHoedanigheid:'onderneming',kvkNummer:'12345678',vestigingsadres:'Fictieve straat 1',vestigingsplaats:'Fictieve plaats'});
  expect(relationIdentityPatch(incomplete,'consument',{})).toEqual({juridischeHoedanigheid:'consument'});
  expect(()=>relationIdentityPatch(incomplete,'consument',{kvk_nummer:'12345678'})).toThrow('relation_identity_overwrite');
  expect(()=>relationIdentityPatch(existing,'onderneming',{vestigingsadres:'Ander adres'})).toThrow('relation_identity_overwrite');
  expect(()=>relationIdentityPatch(incomplete,'onderneming',{kvk_nummer:'abc'})).toThrow();
  expect(()=>relationIdentityPatch(incomplete,'onderneming',{contactpersoon:'Overschrijven'})).toThrow();
  expect(partyPreviewRow.safeParse({...existing,juridische_hoedanigheid:'onbekend'}).success).toBe(false);
 });
 it('blocks bespoke clauses, missing confirmations, duplicate clause and malformed explicit date',async()=>{
  for(const raw of [{...input,conceptConfirmed:false},{...input,clauses:[{key:'c08',value:'Maatwerk'}]},{...input,clauses:[{key:'c01'},{key:'c01'}]},{...input,mandate:{...input.mandate,deadline:'2027-02-30'}},{...input,fee:{...fee,basis:'[open]'}}]){
   await expect(makeObjectDocumentBundle(fixture().ports,raw,signal())).rejects.toThrow();
  }
  const f=fixture(),abort=new AbortController();abort.abort();
  await expect(makeObjectDocumentBundle(f.ports,input,abort.signal)).rejects.toThrow('preview_cancelled');expect(f.objectRead).not.toHaveBeenCalled();
 });
});

import {DEFAULT_PAYMENT,proposedObjectDefaults,splitPaymentText,splitNoDeliveryText,applySplitPaymentVariant,describeObjectPreviewError,FULL_SIGNING_PAYMENT,fullSigningPaymentSchema,applyFullSigningPaymentVariant} from './legalDraftBundleObjectDefaults';
