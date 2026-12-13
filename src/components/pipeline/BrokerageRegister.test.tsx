// @vitest-environment jsdom
import {describe,it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import BrokerageRegister from './BrokerageRegister';
import {createBrokerageDraftVault,createBrokerageWriteFence} from './BrokerageReviewContext';
import {brokerageDecimalInput} from '@/lib/portal/brokerageMoney';
import {brokeragePayload,validateBrokerageResult,type BrokerageClient,type BrokeragePayload} from '@/lib/portal/brokerageRegisterContract';
afterEach(cleanup);
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const payload:BrokeragePayload={status:'concept',basis_kind:'vast_bedrag',basis_cents:null,basis_description:'Vaste vergoeding',rate_bp:null,fixed_cents:1000000,bito_share_bp:10000,partner_allocations:[],bid_id:null,deal_id:null,exact_terms:'Exacte fictieve tekst',evidence_reference:null,change_reason:'Nieuw'};
const summary={id:id(4),object_id:id(1),payer_id:id(2),payer_side:'verkoper' as const,revision:1,status:'concept' as const,gross_cents:1000000,bito_share_bp:10000};
const props={objectId:id(1),relations:[{id:id(2),label:'Test verkoper'},{id:id(3),label:'Test partner'}],bids:[],deals:[],askingPrice:2500000};
describe('commercial register workspace',()=>{
 it('validates amount vs percentage and partner total, denies cross-object results',()=>{
  expect(brokeragePayload.safeParse(payload).success).toBe(true);
  expect(brokeragePayload.safeParse({...payload,bito_share_bp:5000}).success).toBe(false);
  expect(brokeragePayload.safeParse({...payload,rate_bp:150}).success).toBe(false);
  expect(()=>validateBrokerageResult({actie:'lezen',objectId:id(1),after:null},{actie:'lezen',objectId:id(1),items:[{...summary,object_id:id(9)}]})).toThrow();
 });
 it('requires explicit load and payer, uses shared rate and saves concept only',async()=>{
  const client=vi.fn<BrokerageClient>(async c=>c.actie==='registreren'?{actie:c.actie,objectId:c.objectId,streamId:id(4),revision:1}:{actie:'lezen',objectId:c.objectId,items:[]});
  render(<BrokerageRegister {...props} client={client}/>);
  expect(client).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:'Afspraken laden'}));
  await screen.findByText('Geen afspraken geregistreerd.');fireEvent.click(screen.getByRole('button',{name:'Nieuwe afspraak'}));
  expect(screen.getByRole('combobox',{name:'Grondslag',exact:true})).toHaveValue('vraagprijs');
  expect(screen.getByRole('combobox',{name:'Betalingsplichtige relatie',exact:true})).toBeVisible();
  expect(screen.getByRole('combobox',{name:'Betalingsplichtige zijde',exact:true})).toHaveValue('koper');
  fireEvent.click(screen.getByRole('button',{name:'Staffeladvies 1,5% toepassen'}));
  expect(screen.getByRole('button',{name:'Concept registreren'})).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Betalingsplichtige relatie'),{target:{value:id(2)}});
  fireEvent.change(screen.getByLabelText('Betalingsplichtige zijde'),{target:{value:'verkoper'}});
  fireEvent.click(screen.getByRole('button',{name:'Concept registreren'}));
  await waitFor(()=>expect(client).toHaveBeenCalledTimes(3));
  expect(client.mock.calls[1][0]).toMatchObject({actie:'registreren',objectId:id(1),payerId:id(2),side:'verkoper',expectedRevision:0,payload:{status:'concept',rate_bp:150,basis_cents:250000000}});
  expect(await screen.findByRole('alert')).toHaveTextContent('Registratie of nacontrole niet bevestigd');
  expect(screen.queryByText(/Registratie teruggelezen/)).toBeNull();
  expect(screen.queryByRole('button',{name:'Nieuwe afspraak'})).toBeNull();
 });
 it('parses cents and basis points exactly without accepting extra precision or invalid amounts',()=>{
  for(const [input,expected] of [['40',4000],['1.75',175],['0.01',1],['2500000',250000000],['10000.25',1000025],['1.',100]] as const)expect(brokerageDecimalInput(input)).toBe(expected);
  for(const input of ['', 'NaN','-1','1e3','1.234','1,5','1000000000001',' 1'])expect(brokerageDecimalInput(input)).toBeNull();
 });
 it('manual percentage, partner share and fixed amount update correctly',async()=>{
  const client=vi.fn<BrokerageClient>(async c=>c.actie==='registreren'?{actie:c.actie,objectId:c.objectId,streamId:id(4),revision:1}:{actie:'lezen',objectId:c.objectId,items:[]});
  render(<BrokerageRegister {...props} client={client}/>);
  fireEvent.click(screen.getByRole('button',{name:'Afspraken laden'}));
  await screen.findByText('Geen afspraken geregistreerd.');
  fireEvent.click(screen.getByRole('button',{name:'Nieuwe afspraak'}));
  fireEvent.change(screen.getByRole('combobox',{name:'Betalingsplichtige relatie',exact:true}),{target:{value:id(2)}});
  fireEvent.change(screen.getByLabelText('Courtage (%) excl. btw'),{target:{value:'1.75'}});
  expect(screen.getByLabelText('Courtage (%) excl. btw')).toHaveValue(1.75);
  fireEvent.change(screen.getByRole('combobox',{name:'Samenwerkingspartner toevoegen',exact:true}),{target:{value:id(3)}});
  fireEvent.click(screen.getByRole('button',{name:'Partner toevoegen'}));
  fireEvent.change(screen.getByLabelText('Aandeel partner (%)'),{target:{value:'40'}});
  expect(screen.getByLabelText('Aandeel partner (%)')).toHaveValue(40);
  expect(screen.getByText(/Bito: 60%/)).toHaveTextContent(/26[.]250,00/);
  fireEvent.change(screen.getByRole('combobox',{name:'Grondslag',exact:true}),{target:{value:'vast_bedrag'}});
  fireEvent.change(screen.getByLabelText('Vaste vergoeding (€ excl. btw)'),{target:{value:'10000.25'}});
  expect(screen.getByLabelText('Vaste vergoeding (€ excl. btw)')).toHaveValue(10000.25);
  expect(screen.getByText(/Bito: 60%/)).toHaveTextContent(/6[.]000,15/);
  fireEvent.click(screen.getByRole('button',{name:'Concept registreren'}));
  await waitFor(()=>expect(client).toHaveBeenCalledTimes(3));
  expect(client.mock.calls[1][0]).toMatchObject({actie:'registreren',payload:{fixed_cents:1000025,bito_share_bp:6000,partner_allocations:[{relationId:id(3),shareBp:4000}]}});
 });
 it('shows saved revision history, registers exact saved proposal',async()=>{
  const client=vi.fn<BrokerageClient>(async c=>c.actie==='lezen'?{actie:c.actie,objectId:c.objectId,items:[summary]}:c.actie==='historie'?{actie:c.actie,objectId:c.objectId,streamId:id(4),items:[{...payload,stream_id:id(4),revision:1,gross_cents:1000000,created_by:id(8),created_at:'2026-12-10T12:00:00Z'}]}:{actie:c.actie,objectId:c.objectId,streamId:id(4),revision:2});
  render(<BrokerageRegister {...props} client={client}/>);
  fireEvent.click(screen.getByRole('button',{name:'Afspraken laden'}));fireEvent.click(await screen.findByRole('button',{name:'Bekijk afspraak en historie'}));
  await screen.findByText('Versiehistorie');
  fireEvent.change(screen.getByLabelText('Reden statuswijziging'),{target:{value:'Voorstel verzonden'}});
  fireEvent.click(screen.getByRole('button',{name:'Voorstel registreren'}));
  await waitFor(()=>expect(client).toHaveBeenCalledTimes(4));
  expect(client.mock.calls[2][0]).toMatchObject({actie:'registreren',streamId:id(4),expectedRevision:1,payload:{...payload,status:'voorgesteld',change_reason:'Voorstel verzonden'}});
 });
});

it('restores an unsubmitted concept after remount only in its own object, never submits automatically and discards on close',async()=>{
 const vault=createBrokerageDraftVault();
 const client=vi.fn<BrokerageClient>(async c=>({actie:'lezen',objectId:c.objectId,items:[]}));
 const view=(objectId=props.objectId)=><BrokerageRegister {...props} objectId={objectId} client={client} draftOnly draftVault={vault}/>;
 const enter=async()=>{fireEvent.click(screen.getByRole('button',{name:'Afspraken laden'}));await screen.findByText('Geen afspraken geregistreerd.');fireEvent.click(screen.getByRole('button',{name:'Nieuwe afspraak'}));};
 const first=render(view());await enter();
 fireEvent.change(screen.getByLabelText('Exacte voorwaarden'),{target:{value:'Private unsaved terms'}});
 fireEvent.change(screen.getByLabelText('Courtage (%) excl. btw'),{target:{value:'1.75'}});
 first.unmount();
 const other=render(view(id(9)));await enter();
 expect(screen.getByLabelText('Exacte voorwaarden')).toHaveValue('');
 other.unmount();
 render(view());await enter();
 expect(screen.getByLabelText('Exacte voorwaarden')).toHaveValue('Private unsaved terms');
 expect(screen.getByLabelText('Courtage (%) excl. btw')).toHaveValue(1.75);
 expect(client.mock.calls.every(([c])=>c.actie==='lezen')).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'Sluiten'}));
 expect(vault.read(props.objectId+':new')).toBeUndefined();
 fireEvent.click(screen.getByRole('button',{name:'Nieuwe afspraak'}));
 expect(screen.getByLabelText('Exacte voorwaarden')).toHaveValue('');
});

it('requires a fresh read and explicit review of uncertain submission even after remount',async()=>{
 const fence=createBrokerageWriteFence(),ticket=fence.begin(props.objectId);
 const client=vi.fn<BrokerageClient>(async c=>({actie:'lezen',objectId:c.objectId,items:[]}));
 const view=()=> <BrokerageRegister {...props} client={client} draftOnly writeReview={fence}/>;
 const first=render(view());
 fireEvent.click(screen.getByRole('button',{name:'Afspraken laden'}));
 await screen.findByText('Geen afspraken geregistreerd.');
 expect(screen.queryByRole('button',{name:'Nieuwe afspraak'})).toBeNull();
 expect(screen.queryByRole('button',{name:'Eerdere registratie gecontroleerd'})).toBeNull();
 first.unmount();
 fence.finish(props.objectId,ticket,false);
 render(view());
 expect(screen.getByText(/Uitkomst van eerdere registratie onzeker/)).toBeVisible();
 expect(screen.queryByRole('button',{name:'Eerdere registratie gecontroleerd'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Afspraken laden'}));
 fireEvent.click(await screen.findByRole('button',{name:'Eerdere registratie gecontroleerd'}));
 expect(screen.getByRole('button',{name:'Nieuwe afspraak'})).toBeVisible();
 expect(client.mock.calls.every(([c])=>c.actie==='lezen')).toBe(true);
});

it('shows exact saved version and reference only when the separate list matches the registration',async()=>{
 let saved=false;
 const client=vi.fn<BrokerageClient>(async c=>{
  if(c.actie==='registreren'){saved=true;return {actie:c.actie,objectId:c.objectId,streamId:id(4),revision:1};}
  return {actie:'lezen',objectId:c.objectId,items:saved?[{...summary,gross_cents:3750000}]:[]};
 });
 render(<BrokerageRegister {...props} client={client}/>);
 fireEvent.click(screen.getByRole('button',{name:'Afspraken laden'}));
 await screen.findByText('Geen afspraken geregistreerd.');
 fireEvent.click(screen.getByRole('button',{name:'Nieuwe afspraak'}));
 fireEvent.change(screen.getByLabelText('Betalingsplichtige relatie'),{target:{value:id(2)}});
 fireEvent.change(screen.getByLabelText('Betalingsplichtige zijde'),{target:{value:'verkoper'}});
 fireEvent.click(screen.getByRole('button',{name:'Staffeladvies 1,5% toepassen'}));
 expect(screen.getByRole('button',{name:'Concept registreren'})).toBeEnabled();
 fireEvent.click(screen.getByRole('button',{name:'Concept registreren'}));
 expect(await screen.findByText(/Registratie teruggelezen: versie 1/)).toHaveTextContent(id(4));
 expect(client.mock.calls.filter(([c])=>c.actie==='registreren')).toHaveLength(1);
 expect(screen.queryByText('Geen afspraken geregistreerd.')).toBeNull();
});

it('automatically reads the current object on mount and return, without registering anything',async()=>{
 const client=vi.fn<BrokerageClient>(async c=>({actie:'lezen',objectId:c.objectId,items:[summary]}));
 const view=()=> <BrokerageRegister {...props} client={client} autoLoad/>;
 const first=render(view());
 await screen.findByRole('button',{name:'Bekijk afspraak en historie'});
 expect(client).toHaveBeenCalledTimes(1);
 first.unmount();
 render(view());
 await screen.findByRole('button',{name:'Bekijk afspraak en historie'});
 expect(client).toHaveBeenCalledTimes(2);
 expect(client.mock.calls.every(([c])=>c.actie==='lezen'&&c.objectId===props.objectId)).toBe(true);
});

it('does not automatically acknowledge uncertain writes and preserves explicit manual review',async()=>{
 const fence=createBrokerageWriteFence(),ticket=fence.begin(props.objectId);
 fence.finish(props.objectId,ticket,false);
 const client=vi.fn<BrokerageClient>(async c=>({actie:'lezen',objectId:c.objectId,items:[]}));
 render(<BrokerageRegister {...props} client={client} autoLoad writeReview={fence}/>);
 await screen.findByText('Geen afspraken geregistreerd.');
 expect(fence.state(props.objectId)).toBe('uncertain');
 expect(screen.queryByRole('button',{name:'Nieuwe afspraak'})).toBeNull();
 expect(screen.getByRole('button',{name:'Eerdere registratie gecontroleerd'})).toBeVisible();
 expect(client.mock.calls.every(([c])=>c.actie==='lezen')).toBe(true);
});
