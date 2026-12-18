import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
const state=vi.hoisted(()=>({flag:true,admin:true,status:vi.fn(),run:vi.fn()}));
vi.mock('@/lib/bitoAi/feature',()=>({get BITO_AI_V1_ENABLED(){return state.flag;}}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:'a'},session:{user:{id:'a'},access_token:'test.jwt.signature'},isAdmin:state.admin,loading:false})}));
vi.mock('@/lib/bitoAi/client',async importOriginal=>{
 const actual=await importOriginal<typeof import('@/lib/bitoAi/client')>();
 return {...actual,createBitoAiClient:()=>({status:state.status,run:state.run})};
});
import BitoAiContextReview from '@/components/bito-ai/BitoAiContextReview';
const props={scopeKey:'secret-dossier',title:'AI-vastgoedanalyse',description:'Rekenmodel',notice:'Uitsluitend cijfers',text:'Cijfers: 12345',ready:true};
beforeEach(()=>{state.flag=true;state.admin=true;state.status.mockReset().mockResolvedValue({currency:'USD',unit:'micros',enabled:true,paused:false,paidGateOpen:true,warning:'ok',dayUsedMicros:0,monthUsedMicros:0,heldMicros:0,dayLimitMicros:1000000,monthLimitMicros:15000000,dayRequests:0,dayRequestLimit:4,openCount:0});state.run.mockReset().mockImplementation((_token,cmd)=>Promise.resolve({...cmd,text:'Resultaat',inputTokens:40,outputTokens:20,chargeMicros:30,reviewRequired:true}));vi.stubGlobal('crypto',{randomUUID:()=> 'a4d5a5fd-38c8-4589-b6b0-1daf0a3ef242'});});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe('Context review',()=>{
 it('explicit click and status first; source update closes the review',async()=>{
  const {rerender}=render(<BitoAiContextReview {...props}/>);
  expect(state.status).not.toHaveBeenCalled();expect(state.run).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Gegevens controleren'}));
  await screen.findByText('Handmatige opdrachten toegestaan');
  expect(state.run).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Opdracht uitvoeren'}));
  expect(state.run).toHaveBeenCalledTimes(1);
  expect(state.run.mock.calls[0][1]).toMatchObject({mode:'analyse',text:props.text});
  rerender(<BitoAiContextReview {...props} text="Nieuwe cijfers"/>);
  expect(screen.queryByRole('button',{name:'Opdracht uitvoeren'})).not.toBeInTheDocument();
 });
 it('blocks unconfirmed data and unauthorized data',()=>{
  const {rerender}=render(<BitoAiContextReview {...props} ready={false}/>);
  expect(screen.getByRole('button',{name:'Gegevens controleren'})).toBeDisabled();
  state.admin=false;rerender(<BitoAiContextReview {...props}/>);
  expect(screen.queryByText(props.title)).not.toBeInTheDocument();expect(state.status).not.toHaveBeenCalled();
 });
});
