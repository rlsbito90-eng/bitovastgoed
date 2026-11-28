import {describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import PublicatieBeheer from './PublicatieBeheer';
import type {PublicatieConcept} from '@/lib/portal/publicatieSnapshot';
const concept:PublicatieConcept={id:'p',objectId:'internal',revision:3,status:'concept',niveau:'besloten',inhoud:{titel:'Testobject',regio:'Brabant',vastgoedtype:'Bedrijfspand',samenvatting:'Test',vraagprijs:500000,jaarhuur:null,oppervlakte:null,verhuursituatie:null,strategie:null},teaser:null,relatieMachtigingen:[],accountMachtigingen:[],verkoperToestemmingVersie:'v1'};
function setup(patch:Partial<PublicatieConcept>={}){
 const onOpslaan=vi.fn(async()=>({ok:true}));const onStatus=vi.fn(async()=>({ok:true}));
 render(<PublicatieBeheer concept={{...concept,...patch}} relatieOpties={[{id:'r',label:'Test relatie'}]} accountOpties={[{id:'a',label:'Test account'}]} onOpslaan={onOpslaan} onStatus={onStatus}/>);
 return {onOpslaan,onStatus};
}
describe('publicatiebeheer',()=>{
 it('requires explicit preview confirmation before sending publication command',async()=>{
  const {onStatus}=setup();fireEvent.click(screen.getByRole('button',{name:'Publicatie beoordelen'}));
  expect(onStatus).not.toHaveBeenCalled();
  expect(screen.getByText('Testobject')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Publicatie bevestigen'}));
  await waitFor(()=>expect(onStatus).toHaveBeenCalledWith({id:'p',expectedRevision:3,actie:'publiceren'}));
 });
 it('allows manual relation selection, saves concept without publishing',async()=>{
  const {onOpslaan,onStatus}=setup();fireEvent.change(screen.getByLabelText('Publicatieniveau'),{target:{value:'geselecteerd'}});
  fireEvent.click(screen.getByLabelText('Test relatie'));
  expect((screen.getByRole('button',{name:'Publicatie beoordelen'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Concept opslaan'}));
  await waitFor(()=>expect(onOpslaan).toHaveBeenCalledWith(expect.objectContaining({expectedRevision:3,wijzigingen:expect.objectContaining({niveau:'geselecteerd',relatieMachtigingen:['r'],accountMachtigingen:[]})})));
  expect(onStatus).not.toHaveBeenCalled();
 });
 it('blocks publication when consent missing',()=>{
  setup({verkoperToestemmingVersie:null});
  expect((screen.getByRole('button',{name:'Publicatie beoordelen'}) as HTMLButtonElement).disabled).toBe(true);
 });
});
