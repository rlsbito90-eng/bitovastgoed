// @vitest-environment jsdom
import {describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
vi.mock('@/integrations/supabase/client',()=>({supabase:{}}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({})}));
import {TemplateEditor} from './ConnectTemplateAdmin';
import type {TemplateClient,TemplateWorkspace} from '@/lib/portal/agreementTemplateClient';
const key='platform_nda_nl';
const text='Fictieve overeenkomst [juridische naam].';
const docs={format:'bito-connect-draft-bundle-v1',status:'concept',documents:[{key,kind:'platform_nda',language:'nl',title:'Test NDA',text}]};
const empty:TemplateWorkspace={key,concept:null,beoordeeld:false,laatsteVersie:null};
function file(raw:string){
 const f=new File([raw],'concept.json',{type:'application/json'});
 Object.defineProperty(f,'text',{value:async()=>raw});
 return f;
}
describe('local concept import in document editor',()=>{
 it('does not send anything until explicit per-document concept save',async()=>{
  const request=vi.fn<TemplateClient['request']>().mockResolvedValueOnce(empty).mockResolvedValueOnce({...empty,concept:{...docs.documents[0],kind:'platform_nda',language:'nl',revision:1}});
  render(<TemplateEditor client={{request}}/>);
  await screen.findByText('Nog geen concept');
  fireEvent.change(screen.getByLabelText('Conceptbestand'),{target:{files:[file(JSON.stringify(docs))]}});
  await screen.findByText('1 conceptteksten beschikbaar in dit bestand.');
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:'Concept overnemen'}));
  expect((screen.getByLabelText('Volledige overeenkomst') as HTMLTextAreaElement).value).toBe(text);
  expect(screen.getByText('Open invulvelden (1)')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:'Concept opslaan'}));
  await screen.findByText('Concept opgeslagen.');
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][0]).toEqual({actie:'opslaan',key,expectedRevision:0,kind:'platform_nda',language:'nl',title:'Test NDA',text});
  expect(request.mock.calls.every(([c])=>['lezen','opslaan'].includes(c.actie))).toBe(true);
 });
 it('cannot overwrite an existing concept or import a fake approval',async()=>{
  const request=vi.fn<TemplateClient['request']>().mockResolvedValue({...empty,concept:{key,kind:'platform_nda',language:'nl',title:'Bestaand',text:'Bestaande tekst',revision:1}});
  render(<TemplateEditor client={{request}}/>);
  await screen.findByDisplayValue('Bestaande tekst');
  fireEvent.change(screen.getByLabelText('Conceptbestand'),{target:{files:[file(JSON.stringify({...docs,status:'approved'}))]}});
  await screen.findByText('Ongeldig conceptbestand. Gebruik het gecontroleerde JSON-conceptpakket.');
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText('Conceptbestand'),{target:{files:[file(JSON.stringify(docs))]}});
  await screen.findByText('Dit document heeft al een concept. Import overschrijft bestaande teksten niet.');
  expect((screen.getByRole('button',{name:'Concept overnemen'}) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByLabelText('Volledige overeenkomst') as HTMLTextAreaElement).value).toBe('Bestaande tekst');
  expect(request).toHaveBeenCalledTimes(1);
 });
});

it('imports missing concepts only after explicit batch confirmation and refreshes the current document',async()=>{
 const second={key:'terms_of_use_nl',kind:'terms_of_use' as const,language:'nl' as const,title:'Bestaand',text:'Bestaande voorwaarden',revision:4};
 const rows=new Map<string,any>([[second.key,second]]);
 const request=vi.fn<TemplateClient['request']>(async c=>{
  if(c.actie==='opslaan'){expect(c.expectedRevision).toBe(0);expect(rows.has(c.key)).toBe(false);const {actie,expectedRevision,...d}=c;rows.set(c.key,{...d,revision:1});}
  return {key:c.key,concept:rows.get(c.key)??null,beoordeeld:false,laatsteVersie:null};
 });
 render(<TemplateEditor client={{request}}/>);
 await screen.findByText('Nog geen concept');
 const {revision,...existing}=second;
 fireEvent.change(screen.getByLabelText('Conceptbestand'),{target:{files:[file(JSON.stringify({...docs,documents:[...docs.documents,existing]}))]}});
 await screen.findByText('2 conceptteksten beschikbaar in dit bestand.');
 const submit=screen.getByRole('button',{name:'Ontbrekende concepten opslaan'});
 expect(submit).toBeDisabled();expect(request).toHaveBeenCalledTimes(1);
 fireEvent.click(screen.getByLabelText('Ik wil uitsluitend ontbrekende documenten als concept opslaan.'));
 expect(submit).toBeEnabled();fireEvent.click(submit);
 await screen.findByText('Conceptimport afgerond. Geen beoordeling, goedkeuring of vrijgave uitgevoerd.');
 await screen.findByDisplayValue(text);
 expect(screen.getByText('1 teruggelezen · 1 bestaande concepten behouden.')).toBeVisible();
 expect(rows.get(second.key)).toBe(second);
 expect(request.mock.calls.filter(([c])=>c.actie==='opslaan').map(([c])=>c.key)).toEqual([key]);
 expect(request.mock.calls.every(([c])=>['lezen','opslaan'].includes(c.actie))).toBe(true);
});

it('keeps the production concept workspace editable without exposing legal review or approval controls',async()=>{
 const concept={key,kind:'platform_nda' as const,language:'nl' as const,title:'Bestaand',text:'Fictieve overeenkomst',revision:1};
 const request=vi.fn<TemplateClient['request']>().mockResolvedValue({...empty,concept});
 render(<TemplateEditor client={{request}} conceptOnly/>);
 await screen.findByDisplayValue(concept.text);
 expect(screen.getByText('Conceptbeheer · juridische beoordeling en vrijgave blijven gesloten.')).toBeVisible();
 expect(screen.queryByRole('button',{name:'Beoordeling registreren'})).toBeNull();
 expect(screen.queryByRole('button',{name:'Snapshot goedkeuren'})).toBeNull();
 expect(screen.getByRole('button',{name:'Concept opslaan'})).toBeDisabled();
 fireEvent.change(screen.getByLabelText('Volledige overeenkomst'),{target:{value:'Nieuw fictief concept'}});
 expect(screen.getByRole('button',{name:'Concept opslaan'})).toBeEnabled();
 expect(request).toHaveBeenCalledTimes(1);
});

import {ConnectLegalOperatorPreview} from './ConnectTemplateAdminOperatorPreview';
import type {OperatorPort,OperatorWorkspace} from '@/lib/portal/legalDraftBundleOperatorProfile';
const profileFields={legalName:'Fictieve Exploitant BV',place:'Teststad',address:'Teststraat 1',kvk:'12345678',contact:'contact@example.invalid',privacyContact:'privacy@example.invalid'};
const legalDraft={key:'platform_nda_nl',kind:'platform_nda' as const,language:'nl' as const,title:'Fictief NDA',revision:1,text:'[Volledige juridische naam] gevestigd te [plaats], [adres], KvK [nummer].'};
it('creates one explicit profile revision, rereads it and generates only a concept preview',async()=>{
 let stored:OperatorWorkspace={status:'concept_only',profile:null};
 const port=vi.fn<OperatorPort>(async c=>{
  if(c.actie==='concept_opslaan'){expect(c.expectedRevision).toBe(0);stored={status:'concept_only',profile:{...c.fields,revision:1}};}
  return stored;
 });
 const request=vi.fn<TemplateClient['request']>().mockResolvedValue({...empty,concept:legalDraft});
 render(<TemplateEditor client={{request}} conceptOnly operatorPort={port}/>);
 await screen.findByText('Nog geen bedrijfsprofiel');
 for(const [label,k] of [['Juridische bedrijfsnaam','legalName'],['Vestigingsplaats','place'],['Vestigingsadres','address'],['KvK-nummer','kvk'],['Contactgegevens','contact'],['Privacycontact','privacyContact']] as const){
  fireEvent.change(screen.getByLabelText(label),{target:{value:profileFields[k]}});
 }
 const save=screen.getByRole('button',{name:'Bedrijfsconcept opslaan'});
 expect(save).toBeDisabled();
 fireEvent.click(screen.getByLabelText('Ik wil deze gegevens uitsluitend als intern bedrijfsconcept opslaan.'));
 expect(save).toBeEnabled();fireEvent.click(save);
 await screen.findByText('Bedrijfsconcept opgeslagen en teruggelezen.');
 expect(port.mock.calls.map(([c])=>c.actie)).toEqual(['lezen','concept_opslaan','lezen']);
 fireEvent.click(screen.getByRole('button',{name:'Samengesteld concept bekijken'}));
 await screen.findByText('Fictieve Exploitant BV gevestigd te Teststad, Teststraat 1, KvK 12345678.');
 expect(screen.getByText('Alleen conceptvoorbeeld · documentrevisie 1 · bedrijfsrevisie 1')).toBeVisible();
 expect(request.mock.calls.map(([c])=>c.actie)).toEqual(['lezen']);
 expect(screen.queryByRole('button',{name:'Snapshot goedkeuren'})).toBeNull();
});
it('does not render a stale profile preview after a concurrent profile change',async()=>{
 const initial:OperatorWorkspace={status:'concept_only',profile:{...profileFields,revision:1}};
 const port=vi.fn<OperatorPort>().mockResolvedValueOnce(initial).mockResolvedValueOnce({status:'concept_only',profile:{...profileFields,address:'Teststraat 2',revision:2}});
 render(<ConnectLegalOperatorPreview port={port} draft={legalDraft}/>);
 await screen.findByText('Bedrijfsrevisie 1');
 fireEvent.click(screen.getByRole('button',{name:'Samengesteld concept bekijken'}));
 await screen.findByText('Bedrijfsgegevens gewijzigd. Controleer de nieuwe versie.');
 expect(screen.getByText('Bedrijfsrevisie 2')).toBeVisible();
 expect(screen.queryByLabelText('Samengesteld conceptvoorbeeld')).toBeNull();
});


it('pilot review is limited to ready general documents and typed object templates; privacy stays concept-only',async()=>{
 const rows:Record<string,any>={
  platform_nda_nl:{key:'platform_nda_nl',kind:'platform_nda',language:'nl',title:'Test NDA',text:'Fictieve ingevulde tekst',revision:2},
  privacy_notice_nl:{key:'privacy_notice_nl',kind:'privacy_notice',language:'nl',title:'Privacy',text:'Fictieve privacy',revision:1},
  buyer_fee_nl:{key:'buyer_fee_nl',kind:'buyer_fee',language:'nl',title:'Fee',text:'Fictieve parameter [percentage]',revision:1}
 };
 const request=vi.fn<TemplateClient['request']>(async c=>({key:c.key,concept:rows[c.key]??null,beoordeeld:false,laatsteVersie:null}));
 render(<TemplateEditor client={{request}} conceptOnly pilotReview/>);
 await waitFor(()=>expect(screen.getByLabelText('Document')).toBeEnabled());
 fireEvent.change(screen.getByLabelText('Document'),{target:{value:'platform_nda_nl'}});
 await screen.findByDisplayValue('Fictieve ingevulde tekst');
 expect(screen.getByRole('button',{name:'Beoordeling registreren'})).toBeVisible();
 fireEvent.change(screen.getByLabelText('Document'),{target:{value:'privacy_notice_nl'}});
 await screen.findByDisplayValue('Fictieve privacy');
 expect(screen.queryByRole('button',{name:'Beoordeling registreren'})).toBeNull();
 fireEvent.change(screen.getByLabelText('Document'),{target:{value:'buyer_fee_nl'}});
 await screen.findByDisplayValue('Fictieve parameter [percentage]');
 expect(screen.getByRole('button',{name:'Beoordeling registreren'})).toBeVisible();
 expect(request.mock.calls.every(([c])=>c.actie==='lezen')).toBe(true);
});
