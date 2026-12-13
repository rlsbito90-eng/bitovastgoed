// @vitest-environment jsdom
import {describe,it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor,act} from '@testing-library/react';
import BrokerageObjectPanel from './BrokerageObjectPanel';
import {BrokerageReviewProvider,BrokerageCandidateProvider,type BrokerageContextValue} from './BrokerageReviewContext';
afterEach(cleanup);
const id='20000000-0000-4000-8000-000000000001';
const origin='https://review.invalid';
describe('commercial object directory choices',()=>{
 it('loads bids automatically, retries and ignores replaced requests',async()=>{
  let resolve!:(v:any)=>void;
  const delayed=new Promise(r=>resolve=r);
  const old=vi.fn().mockReturnValue(delayed);
  const fresh=vi.fn().mockResolvedValue([{id:'b',label:'New bid'}]);
  const context=(loadBids:BrokerageContextValue['loadBids']):BrokerageContextValue=>({client:vi.fn(),relations:[],objects:[{id,label:'Test object'}],choicesForObject:()=>({bids:[],deals:[]}),draftOnly:true,loadBids});
  const view=(value:BrokerageContextValue)=><BrokerageReviewProvider origin={origin} value={value}><BrokerageObjectPanel objectId={id}/></BrokerageReviewProvider>;
  const v=render(view(context(old)));
  await waitFor(()=>expect(old).toHaveBeenCalledTimes(1));
  v.rerender(view(context(fresh)));
  await screen.findByText('1 beschikbare biedingen');
  expect(old.mock.calls[0][1].aborted).toBe(true);
  await act(async()=>resolve([]));
  expect(screen.getByText('1 beschikbare biedingen')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Biedingskeuzes vernieuwen'}));
  await waitFor(()=>expect(fresh).toHaveBeenCalledTimes(2));
 });
});

it('mounts role concept in the same object panel, without writing or inferring the commercial fee',async()=>{
 const seller='20000000-0000-4000-8000-000000000002';
 const roleClient=vi.fn().mockResolvedValue({objectId:id,revision:0,proposedSide:'onbekend',sellerId:null,changeReason:null,status:'niet_ingesteld'});
 const commercial=vi.fn().mockResolvedValue({actie:'lezen',objectId:id,items:[]});
 const sellersForObject=vi.fn().mockReturnValue([{id:seller,label:'Fictieve verkoper'}]);
 const context:BrokerageContextValue={client:commercial,relations:[],objects:[{id,label:'Test object'}],choicesForObject:()=>({bids:[],deals:[]}),draftOnly:true,roleDraftReview:{client:roleClient,sellersForObject}};
 render(<BrokerageReviewProvider origin={origin} value={context}><BrokerageObjectPanel objectId={id} askingPrice={1500000}/></BrokerageReviewProvider>);
 expect(screen.getByText('Bemiddelingsrol & courtage')).toBeVisible();
 expect(screen.getByText('Commerciële afspraken')).toBeVisible();
 expect(sellersForObject).toHaveBeenCalledWith(id);
 fireEvent.click(screen.getByRole('button',{name:'Rol laden'}));await screen.findByText('Nog niet ingesteld');
 fireEvent.click(screen.getByRole('radio',{name:/Kopersbemiddeling/}));
 expect(screen.getByText('Staffeladvies: 1,5% excl. btw')).toBeVisible();
 expect(commercial).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Afspraken laden'}));await screen.findByText('Geen afspraken geregistreerd.');
 expect(commercial).toHaveBeenCalledTimes(1);expect(roleClient).toHaveBeenCalledTimes(1);
});

it('loads commercial agreements when the authenticated dossier is mounted and re-opened',async()=>{
 const client=vi.fn().mockResolvedValue({actie:'lezen',objectId:id,items:[]});
 const context:BrokerageContextValue={client,relations:[],objects:[{id,label:'Test object'}],choicesForObject:()=>({bids:[],deals:[]}),draftOnly:true,loadBids:vi.fn().mockResolvedValue([])};
 const view=()=> <BrokerageCandidateProvider origin="https://bitovastgoed.vercel.app" value={context} directoryRefresh={{status:'ready',refresh:vi.fn()}}><BrokerageObjectPanel objectId={id}/></BrokerageCandidateProvider>;
 const first=render(view());
 await screen.findByText('Geen afspraken geregistreerd.');
 expect(screen.getByRole('button',{name:'Nieuwe afspraak'})).toBeEnabled();
 expect(client).toHaveBeenCalledTimes(1);
 first.unmount();
 render(view());
 await screen.findByText('Geen afspraken geregistreerd.');
 expect(client).toHaveBeenCalledTimes(2);
 expect(client.mock.calls.every(([c])=>c.actie==='lezen'&&c.objectId===id)).toBe(true);
});

import {legalFieldRegistry,type LegalPreviewKey} from '@/lib/portal/legalDraftBundlePreview';
import {OBJECT_DOCUMENT_PREVIEW_APPROVED} from './BrokerageCrmBoundary';
it('assembles a selected publication-consent and NDA concept in the object panel with no write or approval route',async()=>{
 const seller='20000000-0000-4000-8000-000000000002',at='2026-01-01T10:00:00Z';
 const object=vi.fn().mockResolvedValue({id,objectnaam:'Fictief bedrijfsgebouw',adres:'Testlaan 10',postcode:'1234 AB',plaats:'Teststad',verkoper_relatie_id:seller,eigenaar_relatie_id:seller,is_archived:false,soft_deleted_at:null,updated_at:at});
 const party=vi.fn().mockResolvedValue({id:seller,bedrijfsnaam:'Fictieve Verkoper BV',kvk_nummer:'12345678',vestigingsadres:'Teststraat 1',vestigingspostcode:'1234 AB',vestigingsplaats:'Teststad',vestigingsland:'Nederland',contactpersoon:'CRM-contact',soft_deleted_at:null,updated_at:at});
 const operator=vi.fn(async(c:any)=>{expect(c.actie).toBe('lezen');return {status:'concept_only',profile:{revision:1,legalName:'Fictieve Exploitant BV',place:'Teststad',address:'Teststraat 1',kvk:'12345678',contact:'contact@example.invalid',privacyContact:'privacy@example.invalid'}};});
 const client=vi.fn().mockResolvedValue({actie:'lezen',objectId:id,items:[]});
 const request=vi.fn(async(c:any)=>{expect(c.actie).toBe('lezen');const d=legalFieldRegistry[c.key as LegalPreviewKey];return {key:c.key,concept:{key:c.key,kind:d.kind,language:'nl',title:c.key,text:'Fictief concept. '+d.fields.map(f=>'['+f.label+']').join(' | '),revision:1},beoordeeld:false,laatsteVersie:null};});
 const context:BrokerageContextValue={client,relations:[{id:seller,label:'Fictieve Verkoper BV'}],objects:[{id,label:'Test object'}],choicesForObject:()=>({bids:[],deals:[]}),draftOnly:true,objectDocumentPreview:{object,party,brokerage:client,operator,templates:{request}}};
 expect(OBJECT_DOCUMENT_PREVIEW_APPROVED).toBe(true);
 render(<BrokerageReviewProvider origin={origin} value={context}><BrokerageObjectPanel objectId={id}/></BrokerageReviewProvider>);
 fireEvent.click(screen.getByRole('button',{name:'Dossierbronnen laden'}));
 await screen.findByText('Fictief bedrijfsgebouw · Testlaan 10 · Teststad');
 fireEvent.change(screen.getByLabelText('Verkopende partij'),{target:{value:seller}});
 fireEvent.change(screen.getByLabelText('Verkoper – hoedanigheid'),{target:{value:'onderneming'}});
 expect(screen.getByText('KvK-nummer: 12345678 · CRM')).toBeVisible();
 fireEvent.change(screen.getByLabelText('Verkoper – hoedanigheid'),{target:{value:'consument'}});
 expect(screen.queryByText('KvK-nummer: 12345678 · CRM')).toBeNull();
 expect(screen.getByText('Consumentenvariant: aanvullende juridische beoordeling vereist. Uitsluitend intern concept, niet voor ondertekening of verzending.')).toBeVisible();
 fireEvent.change(screen.getByLabelText('Voorgestelde bemiddelingszijde'),{target:{value:'koper'}});
 for(const [label,value] of [
  ['Transactieomvang en verkoopdoel','Volledige directe vastgoedkoop'],
  ['Volledige naam verkoper (natuurlijke persoon, handelt zelf)','Fictieve Particuliere Verkoper'],
  ['Distributiekanalen','Bito Connect'],
  ['Publicatieduur in dagen','45'],
  ['Startmoment','publicatie'],
  ['Uiterste publicatiedatum','2027-01-31'],
  ['Uitzonderingen op publicatie-exclusiviteit','Bestaande relaties uitgezonderd'],
  ['Doelgroep','Geselecteerde zakelijke relaties'],
  ['Locatiezichtbaarheid','Alleen regio'],
  ['Toegestane media, documenten en NDA','Geen huurdersgegevens']
 ])fireEvent.change(screen.getByLabelText(label),{target:{value}});
 fireEvent.click(screen.getByLabelText('Afwijkende geheimhoudingstermijn'));
 fireEvent.change(screen.getByLabelText('jaren'),{target:{value:'3'}});
 const generate=screen.getByRole('button',{name:'Conceptpakket samenstellen'});
 expect(generate).toBeDisabled();
 fireEvent.click(screen.getByLabelText('Ik kies uitsluitend een intern concept; rol, bevoegdheid en voorwaarden zijn nog niet juridisch bevestigd.'));
 expect(generate).toBeEnabled();fireEvent.click(generate);
 await screen.findByLabelText('Samengesteld objectspecifiek conceptpakket');
 expect(screen.getByText('seller_mandate_nl')).toBeVisible();
 expect(screen.getByText('Verkoper: Fictieve Particuliere Verkoper, natuurlijke persoon, handelend in privé, adres Teststraat 1, 1234 AB Teststad, Nederland')).toBeVisible();expect(screen.getByText('object_nda_c06_nl')).toBeVisible();
 expect(screen.getByText('Voorgestelde rol: kopersbemiddeling · bedrijfsrevisie 1')).toBeVisible();
 expect(client.mock.calls.every(([c])=>c.actie==='lezen')).toBe(true);
 expect(operator.mock.calls.every(([c])=>c.actie==='lezen')).toBe(true);
 expect(request.mock.calls.every(([c])=>c.actie==='lezen')).toBe(true);
 expect(screen.queryByRole('button',{name:/vrijgeven|goedkeuren/i})).toBeNull();
 fireEvent.change(screen.getByLabelText('Doelgroep'),{target:{value:'Andere doelgroep'}});
 expect(screen.queryByLabelText('Samengesteld objectspecifiek conceptpakket')).toBeNull();expect(generate).toBeDisabled();
});
