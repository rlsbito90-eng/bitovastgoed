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

 it('combines filters and search on loaded authorized cards and can reset',async()=>{
  const second={...item,id:'q',titel:'Woonblok',regio:'Randstad',vastgoedtype:'Woning',strategie:'Hold'};
  render(<AanbodOverzicht load={async()=>({items:[item,second],nextCursor:'next'})} detail={async()=>null}/>);
  await screen.findByRole('button',{name:'Bekijk propositie: Woonblok'});
  fireEvent.change(screen.getByLabelText('Regio'),{target:{value:'Randstad'}});
  expect(screen.queryByRole('button',{name:'Bekijk propositie: Testobject'})).toBeNull();
  fireEvent.change(screen.getByLabelText('Zoeken in geladen aanbod'),{target:{value:'niet aanwezig'}});
  expect(screen.queryByRole('button',{name:'Bekijk propositie: Woonblok'})).toBeNull();
  expect(screen.getByText('0 van 2 geladen proposities · meer aanbod beschikbaar')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Filters wissen'}));
  expect(screen.getByRole('button',{name:'Bekijk propositie: Testobject'})).toBeTruthy();
  expect(screen.getByRole('button',{name:'Bekijk propositie: Woonblok'})).toBeTruthy();
 });
 it('does not imply confirmed yield for an unconfirmed rent basis',async()=>{
  const unconfirmed={...item,jaarhuur:40000,presentatie:{oppervlakteType:null,huurgrondslag:'indicatief' as const,prijsconditie:'k.k.' as const,peildatum:'2026-11-30',adres:null,bouwjaar:null,energielabel:null,aantalEenheden:null,rendementsbasisBevestigd:false,media:[]}};
  render(<AanbodOverzicht load={async()=>({items:[unconfirmed],nextCursor:null})} detail={async()=>null}/>);
  await screen.findByRole('button',{name:'Bekijk propositie: Testobject'});
  expect(screen.getByText('Jaarhuur (indicatief)')).toBeTruthy();
  expect(screen.queryByText('BAR')).toBeNull();
 });
 it('returns from verified detail to the filtered offer list',async()=>{
  render(<AanbodOverzicht load={async()=>({items:[item],nextCursor:null})} detail={async()=>item}/>);
  fireEvent.change(screen.getByLabelText('Zoeken in geladen aanbod'),{target:{value:'Testobject'}});
  fireEvent.click(await screen.findByRole('button',{name:'Bekijk propositie: Testobject'}));
  fireEvent.click(await screen.findByRole('button',{name:'Terug naar aanbod'}));
  expect(screen.getByRole('button',{name:'Bekijk propositie: Testobject'})).toBeTruthy();
  expect(screen.queryByText('Testomschrijving')).toBeNull();
 });
});
