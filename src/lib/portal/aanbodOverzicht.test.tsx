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

 it('uses only explicitly released cover metadata and validates media response',async()=>{
  const photo={id:'00000000-0000-4000-8000-000000000001',type:'foto',titel:'Vrijgegeven gevel',mime:'image/jpeg',bytes:3,hoofdfoto:true} as const;
  const presentation={oppervlakteType:null,huurgrondslag:null,prijsconditie:null,peildatum:null,adres:null,bouwjaar:null,energielabel:null,aantalEenheden:null,media:[photo]};
  const row={...item,presentatie:presentation};
  const media=vi.fn(async()=>new Blob(['bad'],{type:'image/png'}));
  render(<AanbodOverzicht load={async()=>({items:[row],nextCursor:null})} detail={async()=>row} media={media}/>);
  await screen.findByRole('button',{name:'Bekijk propositie: Testobject'});
  await waitFor(()=>expect(media).toHaveBeenCalledWith('p',1,photo,expect.any(AbortSignal)));
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.getByText('Geen foto beschikbaar')).toBeTruthy();
 });
 it('never requests a non-designated photo as a cover',async()=>{
  const photo={id:'00000000-0000-4000-8000-000000000001',type:'foto',titel:'Andere foto',mime:'image/jpeg',bytes:3} as const;
  const row={...item,presentatie:{oppervlakteType:null,huurgrondslag:null,prijsconditie:null,peildatum:null,adres:null,bouwjaar:null,energielabel:null,aantalEenheden:null,media:[photo]}};
  const media=vi.fn(async()=>new Blob(['abc'],{type:'image/jpeg'}));
  render(<AanbodOverzicht load={async()=>({items:[row],nextCursor:null})} detail={async()=>row} media={media}/>);
  await screen.findByRole('button',{name:'Bekijk propositie: Testobject'});
  expect(media).not.toHaveBeenCalled();
 });
 it('resets pending detail when the authorized list is replaced',async()=>{
  let resolveDetail:(value:typeof item|null)=>void=()=>{};
  const detail=vi.fn(()=>new Promise<typeof item|null>(resolve=>{resolveDetail=resolve;}));
  const first=async()=>({items:[item],nextCursor:null});
  const replacement=async()=>({items:[{...item,id:'q',titel:'Nieuw aanbod'}],nextCursor:null});
  const {rerender}=render(<AanbodOverzicht load={first} detail={detail}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Bekijk propositie: Testobject'}));
  expect(screen.getByText('Propositie controleren…')).toBeTruthy();
  expect(screen.queryByLabelText('Regio')).toBeNull();
  rerender(<AanbodOverzicht load={replacement} detail={detail}/>);
  await screen.findByRole('button',{name:'Bekijk propositie: Nieuw aanbod'});
  resolveDetail(item);
  await waitFor(()=>expect(screen.queryByText('Propositie controleren…')).toBeNull());
  expect(screen.queryByRole('button',{name:'Terug naar aanbod'})).toBeNull();
 });
});
