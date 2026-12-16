import {describe,it,expect,vi} from 'vitest';
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:{getSession:vi.fn()}}}));
import {collectInvestorCounts,sellerAccountCounts,sellerMessageCount} from './connectDashboardMetrics';
import type {InboxPage} from './accountInboxClient';
const ids=['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003'];
const row=(id:string,status:InboxPage['items'][number]['status'])=>({id,status,revision:0,relatieId:null,contactpersoonId:null,naam:'Test',email:'',emailGeverifieerd:false,koppeling:'geen_match' as const,contactOpties:[]});
describe('Connect dashboard counts',()=>{
 it('counts completed pages only, preserving approval and pending distinction',async()=>{
  const read=vi.fn().mockResolvedValueOnce({items:[row(ids[0],'goedgekeurd'),row(ids[1],'opgeschort')],nextCursor:ids[1]}).mockResolvedValueOnce({items:[row(ids[2],'in_beoordeling')],nextCursor:null});
  await expect(collectInvestorCounts(read)).resolves.toEqual({investors:3,investorsApproved:1,investorsPending:1});expect(read).toHaveBeenNthCalledWith(2,ids[1],undefined);
 });
 it('does not present a partial page as a complete platform total',async()=>{
  await expect(collectInvestorCounts(async()=>({items:[row(ids[0],'goedgekeurd')],nextCursor:ids[0]}),undefined,1)).resolves.toEqual({});
 });
 it('distinguishes confirmed zero from failed or incomplete data',async()=>{
  await expect(collectInvestorCounts(async()=>({items:[],nextCursor:null}))).resolves.toEqual({investors:0,investorsApproved:0,investorsPending:0});
  await expect(collectInvestorCounts(async()=>{throw Error('offline')})).rejects.toThrow();
  expect(sellerAccountCounts({accounts:[]})).toEqual({sellers:0,sellersApproved:0});
  expect(sellerMessageCount({items:[],meer:false})).toEqual({messages:0});
  expect(sellerMessageCount({items:[],meer:true})).toEqual({});
 });
 it('rejects duplicate accounts and cancelled loads',async()=>{
  const read=vi.fn().mockResolvedValueOnce({items:[row(ids[0],'goedgekeurd')],nextCursor:ids[0]}).mockResolvedValueOnce({items:[row(ids[0],'goedgekeurd')],nextCursor:null});
  await expect(collectInvestorCounts(read)).rejects.toThrow('Duplicate');
  const c=new AbortController();c.abort();await expect(collectInvestorCounts(read,c.signal)).rejects.toThrow('Cancelled');
 });
});
