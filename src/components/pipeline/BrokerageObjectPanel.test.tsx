// @vitest-environment jsdom
import {describe,it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor,act} from '@testing-library/react';
import BrokerageObjectPanel from './BrokerageObjectPanel';
import {BrokerageReviewProvider,BrokerageCandidateProvider,type BrokerageContextValue} from './BrokerageReviewContext';
afterEach(cleanup);
const id='20000000-0000-4000-8000-000000000001';
const origin='https://review.invalid';
describe('commercial object directory choices',()=>{
 it('loads bids automatically, retries and ignores replaced requests',async()=>{
  let resolve!:(v:any)=>void;
  const delayed=new Promise(r=>resolve=r);
  const old=vi.fn().mockReturnValue(delayed);
  const fresh=vi.fn().mockResolvedValue([{id:'b',label:'New bid'}]);
  const context=(loadBids:BrokerageContextValue['loadBids']):BrokerageContextValue=>({client:vi.fn(),relations:[],objects:[{id,label:'Test object'}],choicesForObject:()=>({bids:[],deals:[]}),draftOnly:true,loadBids});
  const view=(value:BrokerageContextValue)=><BrokerageReviewProvider origin={origin} value={value}><BrokerageObjectPanel objectId={id}/></BrokerageReviewProvider>;
  const v=render(view(context(old)));
  await waitFor(()=>expect(old).toHaveBeenCalledTimes(1));
  v.rerender(view(context(fresh)));
  await screen.findByText('1 beschikbare biedingen');
  expect(old.mock.calls[0][1].aborted).toBe(true);
  await act(async()=>resolve([]));
  expect(screen.getByText('1 beschikbare biedingen')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Biedingskeuzes vernieuwen'}));
  await waitFor(()=>expect(fresh).toHaveBeenCalledTimes(2));
 });
});

it('mounts role concept in the same object panel, without writing or inferring the commercial fee',async()=>{
 const seller='20000000-0000-4000-8000-000000000002';
 const roleClient=vi.fn().mockResolvedValue({objectId:id,revision:0,proposedSide:'onbekend',sellerId:null,changeReason:null,status:'niet_ingesteld'});
 const commercial=vi.fn().mockResolvedValue({actie:'lezen',objectId:id,items:[]});
 const sellersForObject=vi.fn().mockReturnValue([{id:seller,label:'Fictieve verkoper'}]);
 const context:BrokerageContextValue={client:commercial,relations:[],objects:[{id,label:'Test object'}],choicesForObject:()=>({bids:[],deals:[]}),draftOnly:true,roleDraftReview:{client:roleClient,sellersForObject}};
 render(<BrokerageReviewProvider origin={origin} value={context}><BrokerageObjectPanel objectId={id} askingPrice={1500000}/></BrokerageReviewProvider>);
 expect(screen.getByText('Bemiddelingsrol & courtage')).toBeVisible();
 expect(screen.getByText('Commerciële afspraken')).toBeVisible();
 expect(sellersForObject).toHaveBeenCalledWith(id);
 fireEvent.click(screen.getByRole('button',{name:'Rol laden'}));await screen.findByText('Nog niet ingesteld');
 fireEvent.click(screen.getByRole('radio',{name:/Kopersbemiddeling/}));
 expect(screen.getByText('Staffeladvies: 1,5% excl. btw')).toBeVisible();
 expect(commercial).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Afspraken laden'}));await screen.findByText('Geen afspraken geregistreerd.');
 expect(commercial).toHaveBeenCalledTimes(1);expect(roleClient).toHaveBeenCalledTimes(1);
});

it('loads commercial agreements when the authenticated dossier is mounted and re-opened',async()=>{
 const client=vi.fn().mockResolvedValue({actie:'lezen',objectId:id,items:[]});
 const context:BrokerageContextValue={client,relations:[],objects:[{id,label:'Test object'}],choicesForObject:()=>({bids:[],deals:[]}),draftOnly:true,loadBids:vi.fn().mockResolvedValue([])};
 const view=()=> <BrokerageCandidateProvider origin="https://bitovastgoed.vercel.app" value={context} directoryRefresh={{status:'ready',refresh:vi.fn()}}><BrokerageObjectPanel objectId={id}/></BrokerageCandidateProvider>;
 const first=render(view());
 await screen.findByText('Geen afspraken geregistreerd.');
 expect(screen.getByRole('button',{name:'Nieuwe afspraak'})).toBeEnabled();
 expect(client).toHaveBeenCalledTimes(1);
 first.unmount();
 render(view());
 await screen.findByText('Geen afspraken geregistreerd.');
 expect(client).toHaveBeenCalledTimes(2);
 expect(client.mock.calls.every(([c])=>c.actie==='lezen'&&c.objectId===id)).toBe(true);
});
