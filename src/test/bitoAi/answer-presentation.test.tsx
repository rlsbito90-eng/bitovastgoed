import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import BitoAiAnswer from '@/components/bito-ai/BitoAiAnswer';
import BitoAiWorkspace from '@/components/bito-ai/BitoAiWorkspace';
import type { BitoAiCommand, BitoAiStatus } from '@/lib/bitoAi/client';
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe('Bito AI answer presentation',()=>{
  it('renders headings, emphasis, semantic lists and responsive labeled table cells',()=>{
    const {container}=render(<BitoAiAnswer text={'Er zijn **2 openstaande taken**.\n\n### Vandaag\n- Controleer de overeenkomst\n- Volg het bod op\n\n| Taak | Deadline |\n| --- | --- |\n| Controle | 18 dec. |'}/>);
    expect(screen.getByRole('heading',{name:'Vandaag'})).toBeInTheDocument();
    expect(container.querySelector('strong')?.textContent).toBe('2 openstaande taken');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    const table=screen.getByRole('table');expect(within(table).getByRole('columnheader',{name:'Taak'})).toBeInTheDocument();
    expect(within(table).getByRole('cell',{name:'Controle'})).toBeInTheDocument();
    expect(table.querySelector('td span[aria-hidden="true"]')?.textContent).toBe('Taak');
  });
  it('turns the existing CRM key/value answer into readable cards without losing records',()=>{
    render(<BitoAiAnswer text={'CRM · taken · status = open · 2 gevonden\n• titel = Controleer overeenkomst · deadline = 2026-12-18 · prioriteit = hoog · Veendam\n• titel = Bel kandidaat · deadline = 2026-12-19 · status = open'}/>);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('Controleer overeenkomst')).toBeInTheDocument();
    expect(screen.getByText('Bel kandidaat')).toBeInTheDocument();
    expect(screen.getByText('Veendam')).toBeInTheDocument();
    expect(screen.getByText(/18 dec.*2026/)).toBeInTheDocument();
  });
  it('does not execute or insert HTML or external links and images',()=>{
    const {container}=render(<BitoAiAnswer text={'<img src="https://invalid.example/x" onerror="alert(1)">\n<script>alert(1)</script>\n[Klik](javascript:alert(1))'}/>);
    expect(container.querySelector('img,script,a,iframe')).toBeNull();
    expect(container.textContent).toContain('<script>');
  });
  it('keeps new chat answers visible as structured responses and preserves Enter submission',async()=>{
    vi.stubGlobal('crypto',{randomUUID:()=> 'a4d5a5fd-38c8-4589-b6b0-1daf0a3ef242'});
    const status:BitoAiStatus={currency:'USD',unit:'micros',enabled:true,paused:false,paidGateOpen:true,warning:'ok',dayUsedMicros:0,monthUsedMicros:0,heldMicros:0,dayLimitMicros:15000000,monthLimitMicros:15000000,dayRequests:0,dayRequestLimit:1000,openCount:0};
    const client={status:vi.fn().mockResolvedValue(status),run:vi.fn(async(_t:string,c:BitoAiCommand)=>({...c,text:'### Vandaag\n- **Volg de overeenkomst op**',inputTokens:10,outputTokens:10,chargeMicros:50,reviewRequired:true as const}))};
    render(<BitoAiWorkspace chat accessToken="fixture.jwt.token" client={client}/>);
    await screen.findByText('Handmatige opdrachten toegestaan');
    const input=screen.getByLabelText('Vraag aan Bito AI');fireEvent.change(input,{target:{value:'Welke taken staan open?'}});
    fireEvent.keyDown(input,{key:'Enter',shiftKey:true});expect(client.run).not.toHaveBeenCalled();
    fireEvent.keyDown(input,{key:'Enter'});await screen.findByRole('heading',{name:'Vandaag'});
    expect(client.run).toHaveBeenCalledTimes(1);expect(client.run.mock.calls[0][1].text).toMatch(/^BITO_CHAT_V3 /);
    expect(within(screen.getByRole('log')).getByText('Volg de overeenkomst op')).toBeInTheDocument();
  });
});
