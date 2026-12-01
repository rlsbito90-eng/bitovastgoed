import {describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import ContactAccessPanel from './ContactAccessPanel';
const relatieId='00000000-0000-4000-8000-000000000010',contactpersoonId='00000000-0000-4000-8000-000000000011';
const state={relatieId,contactpersoonId,revision:0,geblokkeerd:false,goedgekeurd:2};
describe('ContactAccessPanel',()=>{
 it('requires reason and explicit confirmation before suspending linked accounts',async()=>{
  const client={read:vi.fn(async()=>state),change:vi.fn(async()=>({relatieId,contactpersoonId,revision:1,geblokkeerd:true,opgeschort:2}))};
  const onChanged=vi.fn();
  render(<ContactAccessPanel client={client} relatieId={relatieId} contactpersoonId={contactpersoonId} onChanged={onChanged}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Contacttoegang blokkeren'}));
  expect(screen.getByRole('button',{name:'Contactwijziging bevestigen'})).toBeDisabled();
  expect(client.change).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Reden van wijziging (verplicht)'),{target:{value:'Bevoegdheid vervallen'}});
  fireEvent.click(screen.getByRole('button',{name:'Contactwijziging bevestigen'}));
  await waitFor(()=>expect(client.change).toHaveBeenCalledWith(state,true,'Bevoegdheid vervallen'));
  await waitFor(()=>expect(onChanged).toHaveBeenCalledWith({relatieId,contactpersoonId,revision:1,geblokkeerd:true,opgeschort:2}));
 });
 it('explains that lifting a block does not reactivate accounts',async()=>{
  const blocked={...state,revision:1,geblokkeerd:true,goedgekeurd:0};
  const client={read:vi.fn(async()=>blocked),change:vi.fn(async()=>({relatieId,contactpersoonId,revision:2,geblokkeerd:false,opgeschort:0}))};
  render(<ContactAccessPanel client={client} relatieId={relatieId} contactpersoonId={contactpersoonId} onChanged={vi.fn()}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Contactblokkade opheffen'}));
  expect(screen.getByText(/heractiveert geen accounts/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Annuleren'}));
  expect(client.change).not.toHaveBeenCalled();
 });
 it('requires a fresh read after an unsuccessful or ambiguous change',async()=>{
  const client={read:vi.fn(async()=>state),change:vi.fn(async()=>{throw Error('conflict');})},onChanged=vi.fn();
  render(<ContactAccessPanel client={client} relatieId={relatieId} contactpersoonId={contactpersoonId} onChanged={onChanged}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Contacttoegang blokkeren'}));
  fireEvent.change(screen.getByLabelText('Reden van wijziging (verplicht)'),{target:{value:'Controle'}});
  fireEvent.click(screen.getByRole('button',{name:'Contactwijziging bevestigen'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Wijziging niet bevestigd');
  expect(screen.queryByRole('button',{name:'Contacttoegang blokkeren'})).toBeNull();
  expect(onChanged).not.toHaveBeenCalled();
 });
});