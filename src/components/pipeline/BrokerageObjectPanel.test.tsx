// @vitest-environment jsdom
import {describe,it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor,act} from '@testing-library/react';
import BrokerageObjectPanel from './BrokerageObjectPanel';
import {BrokerageReviewProvider,type BrokerageContextValue} from './BrokerageReviewContext';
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
