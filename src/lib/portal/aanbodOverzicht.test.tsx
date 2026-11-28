import {describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import AanbodOverzicht from '../../../portal/AanbodOverzicht';
const item={id:'p',revision:1,titel:'Testobject',regio:'Brabant',vastgoedtype:'Bedrijfspand',samenvatting:'Testomschrijving',vraagprijs:500000,jaarhuur:null,oppervlakte:null,verhuursituatie:null,strategie:null};
describe('besloten aanbodinterface',()=>{
 it('fetches detail again rather than displaying a stale card as detail',async()=>{
  const detail=vi.fn(async()=>item);const load=vi.fn(async()=>({items:[item],nextCursor:null}));
  render(<AanbodOverzicht load={load} detail={detail}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Bekijk propositie: Testobject'}));
  await waitFor(()=>expect(detail).toHaveBeenCalledWith('p'));
  expect(await screen.findByText('Testomschrijving')).toBeTruthy();
 });
 it('removes no-longer-authorized item after detail check',async()=>{
  render(<AanbodOverzicht load={async()=>({items:[item],nextCursor:null})} detail={async()=>null}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Bekijk propositie: Testobject'}));
  expect(await screen.findByText('Deze propositie is niet beschikbaar.')).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Bekijk propositie: Testobject'})).toBeNull();
 });
 it('shows an error rather than invented offers when unavailable',async()=>{
  render(<AanbodOverzicht load={async()=>{throw new Error('offline')}} detail={async()=>null}/>);
  expect(await screen.findByText(/Het aanbod kan momenteel niet worden gecontroleerd/)).toBeTruthy();
 });
});
