// @vitest-environment jsdom
import {describe,it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import BrokerageRegister from './BrokerageRegister';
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
