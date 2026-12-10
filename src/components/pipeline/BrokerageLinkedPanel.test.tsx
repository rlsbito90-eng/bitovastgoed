// @vitest-environment jsdom
import {describe,it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import BrokerageLinkedPanel from './BrokerageLinkedPanel';
import {BrokerageReviewProvider} from './BrokerageReviewContext';
import {validateBrokerageResult,type BrokerageClient,type BrokerageCommand} from '@/lib/portal/brokerageRegisterContract';
afterEach(cleanup);
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const row={id:id(1),object_id:id(2),payer_id:id(3),payer_side:'koper' as const,revision:3,status:'akkoord_gecontroleerd' as const,gross_cents:3750000,bito_share_bp:5000,bid_id:id(4),deal_id:id(5),partner_share_bp:null};
const cmd={actie:'gekoppeld',scope:'deal',targetId:id(5),objectId:id(2),after:null} as const;
const value=(client:BrokerageClient)=>({client,relations:[{id:id(3),label:'Test koper'}],objects:[{id:id(2),label:'Test object'}],choicesForObject:()=>({bids:[],deals:[]})});
describe('linked commercial dossier panels',()=>{
 it('hidden without review provider, no automatic fetch',()=>{
  const client=vi.fn<BrokerageClient>();
  render(<MemoryRouter><BrokerageLinkedPanel scope="deal" targetId={id(5)} objectId={id(2)}/></MemoryRouter>);
  expect(screen.queryByText(/Commerciële afspraken/)).toBeNull();expect(client).not.toHaveBeenCalled();
 });
 it('loads exact deal only and links to central object',async()=>{
  const client=vi.fn<BrokerageClient>(async()=>({actie:'gekoppeld',scope:'deal',targetId:id(5),objectId:id(2),items:[row]}));
  render(<MemoryRouter><BrokerageReviewProvider origin="https://crm.invalid" value={value(client)}><BrokerageLinkedPanel scope="deal" targetId={id(5)} objectId={id(2)}/></BrokerageReviewProvider></MemoryRouter>);
  expect(client).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:'Afspraken bekijken'}));
  expect(await screen.findByText(/Test koper · koper · Akkoord gecontroleerd/)).toBeVisible();
  expect(client).toHaveBeenCalledWith(cmd,expect.any(AbortSignal));
  expect(screen.getByRole('link',{name:/Naar objectdossier/})).toHaveAttribute('href','/objecten/'+id(2));
 });
 it('fails closed on incorrect exact links or unrelated relation',()=>{
  const result={actie:'gekoppeld',scope:'deal',targetId:id(5),objectId:id(2),items:[row]};
  expect(()=>validateBrokerageResult(cmd,{...result,items:[{...row,deal_id:id(9)}]})).toThrow();
  expect(()=>validateBrokerageResult({...cmd,scope:'bod',targetId:id(9)},{...result,scope:'bod',targetId:id(9)})).toThrow();
  const rel={actie:'gekoppeld',scope:'relatie',targetId:id(6),objectId:null,after:null} satisfies BrokerageCommand;
  const r={actie:'gekoppeld',scope:'relatie',targetId:id(6),objectId:null,items:[row]};
  expect(()=>validateBrokerageResult(rel,r)).toThrow();
  expect(()=>validateBrokerageResult(rel,{...r,items:[{...row,partner_share_bp:5000}]})).not.toThrow();
 });
});
