// @vitest-environment jsdom
import {describe,it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import BrokerageRoleDraftPanel from './BrokerageRoleDraftPanel';
import {validateRoleDraftResult,type RoleDraftClient,type RoleDraftResult} from '@/lib/portal/brokerageRoleDraftContract';
afterEach(cleanup);
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const objectId=id(1),sellerId=id(2);
const empty:RoleDraftResult={objectId,revision:0,proposedSide:'onbekend',sellerId:null,changeReason:null,status:'niet_ingesteld'};
const saved:RoleDraftResult={objectId,revision:1,proposedSide:'koper',sellerId,changeReason:'Kosteloze publicatie',status:'concept'};
const props={objectId,sellers:[{id:sellerId,label:'Fictieve verkoper'}],askingPrice:1500000};
async function enter(){
 fireEvent.click(screen.getByRole('button',{name:'Rol laden'}));await screen.findByText('Nog niet ingesteld');
 fireEvent.click(screen.getByRole('radio',{name:/Kopersbemiddeling/}));
 fireEvent.change(screen.getByLabelText('Verkopende partij'),{target:{value:sellerId}});
 fireEvent.change(screen.getByLabelText('Reden rolkeuze'),{target:{value:'Kosteloze publicatie'}});
}
describe('object-scoped proposed brokerage role',()=>{
 it('starts unknown, requires explicit choice and exact readback, never creates a fee or legal status',async()=>{
  const client=vi.fn<RoleDraftClient>().mockResolvedValueOnce(empty).mockResolvedValueOnce(saved).mockResolvedValueOnce(saved);
  render(<BrokerageRoleDraftPanel {...props} client={client}/>);
  expect(client).not.toHaveBeenCalled();await enter();
  expect(screen.getByText('Beoogde betaler: koper')).toBeVisible();
  expect(screen.getByText('Staffeladvies: 1,5% excl. btw')).toBeVisible();
  expect(client).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:'Conceptrol registreren'}));
  await screen.findByText('Rolconcept opgeslagen en teruggelezen. Nog niet juridisch bevestigd.');
  expect(client).toHaveBeenCalledTimes(3);
  expect(client.mock.calls[1][0]).toEqual({actie:'concept_registreren',objectId,expectedRevision:0,proposedSide:'koper',sellerId,changeReason:'Kosteloze publicatie'});
  expect(client.mock.calls[2][0]).toEqual({actie:'lezen',objectId});
  expect(screen.getByText('Concept · versie 1')).toBeVisible();
 });
 it('never retries an uncertain registration; requires reload',async()=>{
  const client=vi.fn<RoleDraftClient>().mockResolvedValueOnce(empty).mockResolvedValueOnce(saved).mockResolvedValueOnce(empty).mockResolvedValueOnce(saved);
  render(<BrokerageRoleDraftPanel {...props} client={client}/>);
  await enter();fireEvent.click(screen.getByRole('button',{name:'Conceptrol registreren'}));
  await screen.findByText(/Registratie of nacontrole niet bevestigd/);
  expect(screen.queryByRole('button',{name:'Conceptrol registreren'})).toBeNull();
  expect(client).toHaveBeenCalledTimes(3);
  fireEvent.click(screen.getByRole('button',{name:'Rol laden'}));await screen.findByText('Concept · versie 1');
  expect(screen.getByRole('button',{name:'Conceptrol registreren'})).toBeDisabled();
  expect(client.mock.calls.filter(([c])=>c.actie==='concept_registreren')).toHaveLength(1);
 });
 it('refuses wrong object, role, confirmed status or revision',()=>{
  const command={actie:'concept_registreren',objectId,expectedRevision:0,proposedSide:'koper',sellerId,changeReason:'Kosteloze publicatie'};
  for(const r of [{...saved,objectId:id(9)},{...saved,revision:2},{...saved,proposedSide:'verkoper'},{...saved,status:'bevestigd'}])expect(()=>validateRoleDraftResult(command,r)).toThrow();
 });
 it('read-only view cannot submit; unknown objects stay unknown',async()=>{
  const client=vi.fn<RoleDraftClient>().mockResolvedValue(empty);
  render(<BrokerageRoleDraftPanel {...props} client={client} readOnly/>);
  fireEvent.click(screen.getByRole('button',{name:'Rol laden'}));await screen.findByText('Nog niet ingesteld');
  expect(screen.getByRole('radio',{name:/Kopersbemiddeling/})).toBeDisabled();
  expect(screen.queryByRole('button',{name:'Conceptrol registreren'})).toBeNull();
 });
});
