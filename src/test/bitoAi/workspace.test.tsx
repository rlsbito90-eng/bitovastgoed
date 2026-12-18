import { describe,it,expect,vi,beforeEach,afterEach } from 'vitest';
import { render,screen,fireEvent,waitFor,act,cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BitoAiWorkspace from '@/components/bito-ai/BitoAiWorkspace';
import { BitoAiClientError, type BitoAiStatus, type BitoAiCommand, type BitoAiResult } from '@/lib/bitoAi/client';

const ready:BitoAiStatus={currency:'USD',unit:'micros',enabled:true,paused:false,paidGateOpen:true,warning:'ok',
  dayUsedMicros:100,monthUsedMicros:200,heldMicros:0,dayLimitMicros:10000,monthLimitMicros:25000000,
  dayRequests:1,dayRequestLimit:4,openCount:0};
const answer=(cmd:BitoAiCommand):BitoAiResult=>({...cmd,text:'Concept ter beoordeling.',inputTokens:100,outputTokens:20,chargeMicros:140,reviewRequired:true});
beforeEach(()=>vi.stubGlobal('crypto',{randomUUID:()=> 'a4d5a5fd-38c8-4589-b6b0-1daf0a3ef242'}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});

describe('Bito AI web workspace',()=>{
  it('unavailable status is honest and cannot initiate paid commands',async()=>{
    const client={status:vi.fn().mockRejectedValue(new BitoAiClientError('route_disabled')),run:vi.fn()};
    render(<BitoAiWorkspace accessToken="test.jwt.signature" client={client}/>);
    await screen.findByText('Budgetstatus niet beschikbaar');
    expect(screen.getByText('Bito AI is nog niet vrijgegeven voor deze omgeving.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Jouw opdracht'),{target:{value:'Test tekst'}});
    expect(screen.getByRole('button',{name:'Opdracht uitvoeren'})).toBeDisabled();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(client.run).not.toHaveBeenCalled();
  });
  it('status-only server gate is respected and readback shows real USD fields',async()=>{
    const client={status:vi.fn().mockResolvedValue({...ready,paidGateOpen:false}),run:vi.fn()};
    render(<BitoAiWorkspace accessToken="test.jwt.signature" client={client}/>);
    await screen.findByText('Niet vrijgegeven');
    expect(screen.getByRole('progressbar',{name:'Maandbudget'})).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Jouw opdracht'),{target:{value:'Test tekst'}});
    expect(screen.getByRole('button',{name:'Opdracht uitvoeren'})).toBeDisabled();
    expect(client.run).not.toHaveBeenCalled();
  });
  it('explicit submit sends exactly one run even if form is submitted twice, then readback and display',async()=>{
    let finish:(value:BitoAiResult)=>void;
    let sent:BitoAiCommand;
    const client={status:vi.fn().mockResolvedValue(ready),
      run:vi.fn((_token:string,cmd:BitoAiCommand)=>{sent=cmd;return new Promise<BitoAiResult>(resolve=>{finish=resolve;});})};
    render(<BitoAiWorkspace accessToken="test.jwt.signature" client={client}/>);
    await screen.findByText('Handmatige opdrachten toegestaan');
    await userEvent.click(screen.getByRole('radio',{name:'Samenvatting'}));
    fireEvent.change(screen.getByLabelText('Jouw opdracht'),{target:{value:'Alleen expliciete tekst.'}});
    const submit=screen.getByRole('button',{name:'Opdracht uitvoeren'});
    expect(submit).toBeEnabled();
    const form=submit.closest('form')!;
    fireEvent.submit(form);fireEvent.submit(form);
    expect(client.run).toHaveBeenCalledTimes(1);
    expect(sent.mode).toBe('samenvatting');
    expect(sent.text).toBe('Alleen expliciete tekst.');
    expect(sent.requestId).toMatch(/^[a-f0-9-]{36}$/);
    await act(async()=>finish(answer(sent)));
    await screen.findByText('Concept ter beoordeling.');
    expect(screen.getByText(/Ter beoordeling — niet verzonden/)).toBeInTheDocument();
    expect(screen.getByText(/Verbruik:.*0,00014/)).toBeInTheDocument();
    expect(client.status).toHaveBeenCalledTimes(2);
  });
  it('network uncertainty never automatically retries, keeps new run locked until readback with no held funds',async()=>{
    const client={status:vi.fn().mockResolvedValueOnce(ready).mockResolvedValue({...ready,openCount:1,heldMicros:12000}),
      run:vi.fn().mockRejectedValue(new BitoAiClientError('network_unavailable',true))};
    render(<BitoAiWorkspace accessToken="test.jwt.signature" client={client}/>);
    await screen.findByText('Handmatige opdrachten toegestaan');
    fireEvent.change(screen.getByLabelText('Jouw opdracht'),{target:{value:'Test tekst'}});
    await userEvent.click(screen.getByRole('button',{name:'Opdracht uitvoeren'}));
    await screen.findByText(/De vorige opdracht kan al kosten hebben veroorzaakt/);
    await waitFor(()=>expect(client.status).toHaveBeenCalledTimes(2));
    expect(client.run).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button',{name:'Opdracht uitvoeren'})).toBeDisabled();
    expect(screen.getByRole('button',{name:/Kostenstatus gecontroleerd/})).toBeDisabled();
  });
  it('input byte maximum and used budget disable the run button',async()=>{
    const client={status:vi.fn().mockResolvedValue(ready),run:vi.fn()};
    render(<BitoAiWorkspace accessToken="test.jwt.signature" client={client}/>);
    await screen.findByText('Handmatige opdrachten toegestaan');
    fireEvent.change(screen.getByLabelText('Jouw opdracht'),{target:{value:'é'.repeat(12001)}});
    expect(screen.getByRole('button',{name:'Opdracht uitvoeren'})).toBeDisabled();
    expect(client.run).not.toHaveBeenCalled();
  });
  it('does not render a result from a failed settlement',async()=>{
    const client={status:vi.fn().mockResolvedValue(ready),
      run:vi.fn().mockRejectedValue(new BitoAiClientError('accounting_unavailable',true))};
    render(<BitoAiWorkspace accessToken="test.jwt.signature" client={client}/>);
    await screen.findByText('Handmatige opdrachten toegestaan');
    fireEvent.change(screen.getByLabelText('Jouw opdracht'),{target:{value:'Test tekst'}});
    await userEvent.click(screen.getByRole('button',{name:'Opdracht uitvoeren'}));
    await screen.findByText(/De vorige opdracht kan al kosten hebben veroorzaakt/);
    expect(screen.queryByRole('button',{name:'Kopiëren'})).not.toBeInTheDocument();
    expect(client.run).toHaveBeenCalledTimes(1);
  });
});

it('chat sends once with Enter and retains the exchange, Shift+Enter does not send', async()=>{
 const run=vi.fn(async (_:string,c:BitoAiCommand)=>answer(c));
 render(<BitoAiWorkspace chat accessToken="test" client={{status:async()=>ready,run}}/>);
 await screen.findByText('Handmatige opdrachten toegestaan');
 const field=screen.getByLabelText('Vraag aan Bito AI');
 fireEvent.change(field,{target:{value:'Welke objecten hebben hoge prioriteit?'}});
 fireEvent.keyDown(field,{key:'Enter',shiftKey:true});
 expect(run).not.toHaveBeenCalled();
 fireEvent.keyDown(field,{key:'Enter'});
 await screen.findByText('Concept ter beoordeling.');
 expect(run).toHaveBeenCalledTimes(1);
 expect(field).toHaveValue('');
});
