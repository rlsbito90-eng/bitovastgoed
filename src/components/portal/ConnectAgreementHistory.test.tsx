import {describe,it,expect,vi,beforeEach} from 'vitest';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import ConnectAgreementHistory from './ConnectAgreementHistory';
const {history,proof,download,auth,session}=vi.hoisted(()=>({history:vi.fn(),proof:vi.fn(),download:vi.fn(),auth:{isAdmin:true,heeftToegang:true,loading:false,user:{id:'staff'}},session:vi.fn()}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>auth}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:{getSession:session}}}));
vi.mock('@/lib/portal/agreementHistory',()=>({maakAgreementHistoryClient:()=>({history,proof})}));
vi.mock('../../../portal/receiptContract',async(importOriginal)=>{
 const actual=await importOriginal<typeof import('../../../portal/receiptContract')>();
 return {...actual,downloadAgreementPdf:download};
});
const objectId='20000000-0000-4000-8000-000000000001',relatieId='20000000-0000-4000-8000-000000000002',bewijs='20000000-0000-4000-8000-000000000003',contactId='20000000-0000-4000-8000-000000000004';
const row={bewijs,relatieId,contactId,partij:'Fictieve partij',contact:'Fictief contact',kind:'nda',revision:1,datum:'2026-12-01T10:00:00Z',hash:'a'.repeat(64),actueleVersie:false,bevoegd:true,versieType:'voorwaarden',ingetrokken:false};
beforeEach(()=>{
 vi.resetAllMocks();auth.isAdmin=true;
 history.mockResolvedValue({ok:true,objectId,relatieId:null,items:[row],nextCursor:null});
 proof.mockResolvedValue({ok:true,objectId,relatieId:null,item:{...row,tekst:'Fictieve testtekst'}});
 session.mockResolvedValue({data:{session:{user:{id:'staff'},access_token:'test-only'}},error:null});
 download.mockResolvedValue(undefined);
});
describe('object agreement evidence PDF',()=>{
 it('uses the exact selected receipt and authenticated relation PDF, not a local text export',async()=>{
  render(<ConnectAgreementHistory objectId={objectId}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Bekijk bewijs'}));
  fireEvent.click(await screen.findByRole('button',{name:'Akkoordbewijs downloaden (PDF)'}));
  await waitFor(()=>expect(download).toHaveBeenCalledTimes(1));
  expect(download).toHaveBeenCalledWith('test-only','/api/internal/connect/relatieakkoord-pdf',{relatieId,bewijs},'akkoordbewijs-'+bewijs+'.pdf',expect.any(Function));
  expect(screen.queryByText(/\.txt/)).toBeNull();
 });
 it('does not expose administrator PDF for an ordinary employee',async()=>{
  auth.isAdmin=false;
  render(<ConnectAgreementHistory objectId={objectId}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Bekijk bewijs'}));
  await screen.findByText('Fictieve testtekst');
  expect(screen.queryByRole('button',{name:'Akkoordbewijs downloaden (PDF)'})).toBeNull();
  expect(download).not.toHaveBeenCalled();
 });
 it('reports server PDF failure without constructing a substitute document',async()=>{
  download.mockRejectedValueOnce(Error('unavailable'));
  render(<ConnectAgreementHistory objectId={objectId}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Bekijk bewijs'}));
  fireEvent.click(await screen.findByRole('button',{name:'Akkoordbewijs downloaden (PDF)'}));
  expect((await screen.findByRole('alert')).textContent).toContain('PDF niet beschikbaar');
  expect(download).toHaveBeenCalledTimes(1);
 });
});
