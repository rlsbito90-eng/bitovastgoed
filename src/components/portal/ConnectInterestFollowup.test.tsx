import {describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import ConnectInterestFollowup from './ConnectInterestFollowup';
import type {FollowupPage} from '@/lib/portal/interestFollowup';

const {request}=vi.hoisted(()=>({request:vi.fn()}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({heeftToegang:true,loading:false,user:{id:'synthetic-admin'}})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:{getSession:vi.fn()}}}));
vi.mock('@/lib/portal/interestFollowup',()=>({maakInterestFollowupClient:()=>request}));
const base={eventId:'a',relatieId:'r',candidateId:'c',relatie:'Relatie A',contact:'Contact A',revision:1,datum:'2026-11-30T12:00:00Z',uitkomst:'bestaand' as const,voorkeur:null,momenten:[],taakId:null,taakStatus:null};
const page:FollowupPage={ok:true,objectId:'o',relatieId:null,nextCursor:null,items:[{...base,type:'interesse'},{...base,eventId:'b',relatie:'Relatie B',type:'bod',taakId:'t',taakStatus:'open'},{...base,eventId:'v',relatie:'Relatie C',type:'bezichtiging'}]};

describe('Connect commercial follow-up filters',()=>{
 it('filters only loaded reactions and does not send new requests or write CRM data',async()=>{
  request.mockClear();request.mockResolvedValue(page);
  render(<MemoryRouter><ConnectInterestFollowup objectId="o"/></MemoryRouter>);
  const bids=await screen.findByRole('button',{name:'Biedingen (1)'});
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(bids);
  expect(screen.getByText('Relatie B · Contact A')).toBeTruthy();
  expect(screen.getByRole('link',{name:'Open biedingen'}).getAttribute('href')).toBe('/objecten/o?tab=dealflow#biedingen');
  expect(screen.queryByText('Relatie A · Contact A')).toBeNull();
  fireEvent.click(screen.getByLabelText('Zonder gekoppelde opvolgtaak'));
  expect(screen.getByText('Geen reacties in deze selectie.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Alle (3)'}));
  expect(screen.getByText(/2 van 3 geladen reacties/)).toBeTruthy();
  expect(screen.queryByText('Relatie B · Contact A')).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
 });
 it('reports an unavailable response without claiming zero reactions and permits explicit reload',async()=>{
  request.mockReset();request.mockRejectedValueOnce(Error('unavailable')).mockResolvedValueOnce(page);
  render(<MemoryRouter><ConnectInterestFollowup objectId="o"/></MemoryRouter>);
  expect((await screen.findByRole('alert')).textContent).toContain('aantal reacties is onbekend');
  expect(screen.queryByText('Nog geen reacties via Bito Connect.')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Opnieuw proberen'}));
  await screen.findByRole('button',{name:'Biedingen (1)'});
  expect(request).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('alert')).toBeNull();
 });
});
