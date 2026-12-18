import { describe,it,expect,vi,beforeEach,afterEach } from 'vitest';
import { render,screen,fireEvent,cleanup,waitFor } from '@testing-library/react';
import { candidate } from './matching-fixture';

const state=vi.hoisted(()=>({flag:true,admin:true,actor:'admin-1',sessionActor:'admin-1',loading:false,status:vi.fn(),run:vi.fn()}));
vi.mock('@/lib/bitoAi/feature',()=>({get BITO_AI_V1_ENABLED(){return state.flag;}}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:{id:state.actor},session:{user:{id:state.sessionActor},access_token:'test.jwt.signature'},isAdmin:state.admin,loading:state.loading})}));
vi.mock('@/lib/bitoAi/client',async importOriginal=>{
  const actual=await importOriginal<typeof import('@/lib/bitoAi/client')>();
  return {...actual,createBitoAiClient:()=>({status:state.status,run:state.run})};
});
import BitoAiMatchingReview from '@/components/bito-ai/BitoAiMatchingReview';
const ready={currency:'USD',unit:'micros',enabled:true,paused:false,paidGateOpen:true,warning:'ok',dayUsedMicros:0,monthUsedMicros:0,heldMicros:0,dayLimitMicros:100000,monthLimitMicros:25000000,dayRequests:0,dayRequestLimit:4,openCount:0};
beforeEach(()=>{
  Object.assign(state,{flag:true,admin:true,actor:'admin-1',sessionActor:'admin-1',loading:false});
  state.status.mockReset().mockResolvedValue(ready);
  state.run.mockReset().mockImplementation((_token,cmd)=>Promise.resolve({...cmd,text:'K1: controleer het zoekgebied.',inputTokens:40,outputTokens:20,chargeMicros:30,reviewRequired:true}));
  vi.stubGlobal('crypto',{randomUUID:()=> 'a4d5a5fd-38c8-4589-b6b0-1daf0a3ef242'});
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
const list=[candidate('first-id','Local Name One'),candidate('second-id','Local Name Two')];
function chooseOne(){
  fireEvent.click(screen.getByRole('button',{name:'Selecteer voor analyse'}));
  fireEvent.click(screen.getByRole('checkbox',{name:'Local Name One'}));
  fireEvent.click(screen.getByRole('button',{name:'Gegevens controleren (1)'}));
}
describe('AI review of current matching shortlist',()=>{
  it('makes no request merely by opening or selecting; explicitly runs exact minimized analysis only after status check',async()=>{
    render(<BitoAiMatchingReview candidates={list} portfolio={false} objectKey="local-object"/>);
    expect(state.status).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Selecteer voor analyse'}));
    expect(state.status).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox',{name:'Local Name Two'}));
    expect(state.run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Gegevens controleren (1)'}));
    await screen.findByText('Handmatige opdrachten toegestaan');
    const data=screen.getByLabelText('Gegevens voor AI (alleen lezen)') as HTMLTextAreaElement;
    expect(data.readOnly).toBe(true);
    expect(data.value).not.toContain('Local Name Two');
    expect(data.value).not.toContain('second-id');
    expect(data.value).not.toContain('local-object');
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Opdracht uitvoeren'}));
    await screen.findByText('K1: controleer het zoekgebied.');
    expect(state.run).toHaveBeenCalledTimes(1);
    expect(state.run.mock.calls[0][1]).toMatchObject({mode:'analyse',text:data.value});
  });
  it('hides review outside an active admin session and with feature off',()=>{
    for(const patch of [{flag:false},{admin:false},{sessionActor:'other'},{loading:true}]){
      Object.assign(state,{flag:true,admin:true,sessionActor:'admin-1',loading:false},patch);
      const view=render(<BitoAiMatchingReview candidates={list} portfolio={false} objectKey="obj"/>);
      expect(screen.queryByText('AI-matchanalyse')).not.toBeInTheDocument();
      view.unmount();
    }
    expect(state.status).not.toHaveBeenCalled();
  });
  it('does not expose more than eight candidates',()=>{
    render(<BitoAiMatchingReview candidates={Array.from({length:9},(_,i)=>candidate('id'+i,'Local '+i))} portfolio={false} objectKey="obj"/>);
    fireEvent.click(screen.getByRole('button',{name:'Selecteer voor analyse'}));
    expect(screen.getAllByRole('checkbox')).toHaveLength(8);
    expect(screen.queryByRole('checkbox',{name:'Local 8'})).not.toBeInTheDocument();
    expect(state.status).not.toHaveBeenCalled();
  });
  it('releases no stale output after changing the object or source evidence',async()=>{
    const {rerender}=render(<BitoAiMatchingReview candidates={list} portfolio={false} objectKey="obj"/>);
    chooseOne();
    await screen.findByText('Handmatige opdrachten toegestaan');
    let complete:(value:any)=>void=()=>{};
    state.run.mockImplementationOnce(()=>new Promise(resolve=>{complete=resolve;}));
    fireEvent.click(screen.getByRole('button',{name:'Opdracht uitvoeren'}));
    expect(state.run).toHaveBeenCalledTimes(1);
    rerender(<BitoAiMatchingReview candidates={list} portfolio={true} objectKey="new-obj"/>);
    complete({text:'stale answer'});
    await waitFor(()=>expect(screen.queryByText('stale answer')).not.toBeInTheDocument());
    expect(screen.getByRole('button',{name:'Selecteer voor analyse'})).toBeInTheDocument();
  });
  it('blocks paid analysis if the backend gate is off',async()=>{
    state.status.mockResolvedValue({...ready,paidGateOpen:false});
    render(<BitoAiMatchingReview candidates={list} portfolio={false} objectKey="obj"/>);
    chooseOne();
    await screen.findByText('Niet vrijgegeven');
    expect(screen.getByRole('button',{name:'Opdracht uitvoeren'})).toBeDisabled();
    expect(state.run).not.toHaveBeenCalled();
  });
});
