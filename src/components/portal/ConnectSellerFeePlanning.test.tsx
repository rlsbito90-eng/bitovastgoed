// @vitest-environment jsdom
import {describe,it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import ConnectSellerFeePlanning from './ConnectSellerFeePlanning';
import {calculateBrokerageSplit,brokerageSuggestion,sellerFeeDraft} from '@/lib/portal/sellerFeePlanning';
afterEach(cleanup);
describe('seller fee concept and internal collaboration',()=>{
 it('calculates total and Bito/partner share without double counting',()=>{
  expect(calculateBrokerageSplit(2_500_000,150,5000)).toEqual({total:37500,bito:18750,partner:18750});
  const r=calculateBrokerageSplit(123456.78,75,3333)!;expect(Math.round((r.bito+r.partner)*100)).toBe(Math.round(r.total*100));
  expect(calculateBrokerageSplit(500000,200,10000)).toEqual({total:10000,bito:10000,partner:0});
  expect(calculateBrokerageSplit(500000,200,NaN)).toBeNull();expect(calculateBrokerageSplit(500000,200,10001)).toBeNull();
  expect(brokerageSuggestion(4_000_000,false)).toBe(150);expect(brokerageSuggestion(4_000_000,true)).toBeNull();
 });
 it('requires explicit legal terms and never adds partner split to seller draft',()=>{
  const x={percentageBp:75,basis:'Afgesproken koopsom',entitlement:'Expliciete aanspraakafspraak',payment:'Expliciete betaalafspraak',noncompletion:'Expliciete voorbehouden',precedence:'Expliciete voorrang'};
  expect(sellerFeeDraft({...x,entitlement:''})).toBeNull();expect(sellerFeeDraft({...x,percentageBp:0})).toBeNull();
  const text=sellerFeeDraft(x)!;expect(text).toContain('0,75%');expect(text).toContain('Expliciete aanspraakafspraak');expect(text).not.toContain('partner');
 });
 it('no fee by default; cooperation allocation internal and draft requires all fields',()=>{
  const append=vi.fn();render(<ConnectSellerFeePlanning indicativePrice={2500000} onAppendDraft={append}/>);
  fireEvent.click(screen.getByText('Verkoperscourtage en samenwerking · intern concept'));
  expect(screen.queryByLabelText('Totale verkoperscourtage (%) excl. btw')).toBeNull();
  fireEvent.click(screen.getByLabelText('Verkoperscourtage voorbereiden'));fireEvent.click(screen.getByRole('button',{name:'Staffeladvies toepassen'}));
  expect(screen.getByLabelText('Totale verkoperscourtage (%) excl. btw')).toHaveValue(1.5);
  fireEvent.click(screen.getByLabelText('Samenwerking met andere adviseur'));expect(screen.queryByRole('button',{name:'Staffeladvies toepassen'})).toBeNull();
  fireEvent.change(screen.getByLabelText('Aandeel Bito in totale courtage (%)'),{target:{value:'50'}});
  const btn=screen.getByRole('button',{name:'Toevoegen aan conceptvoorwaarden'});expect(btn).toBeDisabled();
  for(const name of ['Berekeningsgrondslag','Ontstaan aanspraak','Opeisbaarheid en betaling','Voorbehouden en niet-doorgaan','Verhouding tot overige voorwaarden'])fireEvent.change(screen.getByLabelText(name),{target:{value:'Test '+name}});
  expect(btn).not.toBeDisabled();fireEvent.click(btn);expect(append).toHaveBeenCalledOnce();expect(append.mock.calls[0][0]).not.toContain('50%');
 });
});
