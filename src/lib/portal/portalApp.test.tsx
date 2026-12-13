import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import PortalApp from '../../../portal/PortalApp';
import type { PortalAuth } from '../../../portal/authClient';

function adapter():PortalAuth {
  return {requestLink:vi.fn(async()=>{}),status:vi.fn(async()=>null),signOut:vi.fn(async()=>{}),subscribe:vi.fn(()=>()=>{})};
}
describe('isolated portal access screens',()=>{
  it('does not offer signup when disabled',()=>{
    render(<PortalApp auth={null}/>);
    expect(screen.getByText('Bito Connect is nog niet geopend.')).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Toegang aanvragen'})).toBeNull();
  });
  it('separates login from registration',async()=>{
    const auth=adapter();
    render(<PortalApp auth={auth}/>);
    await screen.findByRole('button',{name:'Inloglink aanvragen'});
    fireEvent.change(screen.getByLabelText('E-mailadres'),{target:{value:'buyer@example.invalid'}});
    fireEvent.click(screen.getByRole('button',{name:'Inloglink aanvragen'}));
    await waitFor(()=>expect(auth.requestLink).toHaveBeenCalledWith('buyer@example.invalid',false));
    await screen.findByText(/Als je aanvraag kan worden verwerkt/);
    fireEvent.click(within(screen.getByRole('region',{name:'Accounttoegang'})).getByRole('button',{name:'Toegang aanvragen'}));
    fireEvent.click(screen.getByRole('button',{name:'Verificatielink aanvragen'}));
    await waitFor(()=>expect(auth.requestLink).toHaveBeenCalledWith('buyer@example.invalid',true));
  });
  it('fails closed when account API unavailable',async()=>{
    const auth={...adapter(),status:vi.fn(async()=>{throw new Error('offline');})};
    render(<PortalApp auth={auth}/>);
    expect(await screen.findByText('Toegang tijdelijk niet beschikbaar')).toBeTruthy();
    expect(screen.queryByText('Welkom')).toBeNull();
  });
  it('shows pending review, not offers',async()=>{
    const auth={...adapter(),status:vi.fn(async()=>({status:'in_beoordeling' as const,toegang:false}))};
    render(<PortalApp auth={auth}/>);
    expect(await screen.findByText(/Je aanvraag is ontvangen/)).toBeTruthy();
    expect(screen.queryByText('Welkom')).toBeNull();
  });
  it('uses the same outward email-link response on provider success and failure',async()=>{
    const requestLink=vi.fn(async()=>{});
    render(<PortalApp auth={{...adapter(),requestLink}}/>);
    const submit=await screen.findByRole('button',{name:'Inloglink aanvragen'});
    fireEvent.change(screen.getByLabelText('E-mailadres'),{target:{value:'buyer@example.invalid'}});
    fireEvent.click(submit);
    const message=(await screen.findByText(/Als je aanvraag kan worden verwerkt/)).textContent;
    requestLink.mockRejectedValueOnce(Error('provider error'));
    fireEvent.click(submit);
    await waitFor(()=>expect(requestLink).toHaveBeenCalledTimes(2));
    expect((await screen.findByText(/Als je aanvraag kan worden verwerkt/)).textContent).toBe(message);
    fireEvent.change(screen.getByLabelText('E-mailadres'),{target:{value:'other@example.invalid'}});
    expect(screen.queryByText(/Als je aanvraag kan worden verwerkt/)).toBeNull();
  });
  it('exposes a profile handoff only after approved account access, with no identity parameters',async()=>{
    const auth:PortalAuth={...adapter(),status:async()=>({status:'goedgekeurd',toegang:true}),aanbod:{lijst:async()=>({items:[],nextCursor:null}),detail:async()=>null}};
    render(<PortalApp auth={auth}/>);
    fireEvent.click(await screen.findByRole('button',{name:'Mijn zoekprofiel'}));
    const link=screen.getByRole('link',{name:/Investeringsprofiel doorgeven/});
    expect(link.getAttribute('href')).toBe('https://bitovastgoed.nl/investeringsprofiel/');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.getAttribute('referrerpolicy')).toBe('no-referrer');
  });
  it('keeps content hidden when provider events arrive during a failed logout',async()=>{
    let emit=()=>{};let rejectLogout:(reason:Error)=>void=()=>{};
    const status=vi.fn(async()=>({status:'goedgekeurd' as const,toegang:true}));
    const auth:PortalAuth={...adapter(),status,subscribe:cb=>{emit=cb;return()=>{};},signOut:()=>new Promise<void>((_,reject)=>{rejectLogout=reject;}),aanbod:{lijst:async()=>({items:[],nextCursor:null}),detail:async()=>null}};
    render(<PortalApp auth={auth}/>);
    await screen.findByRole('button',{name:'Mijn zoekprofiel'});
    const before=status.mock.calls.length;
    fireEvent.click(screen.getByRole('button',{name:'Uitloggen'}));
    act(()=>emit());
    expect(screen.queryByRole('button',{name:'Mijn zoekprofiel'})).toBeNull();
    await act(async()=>rejectLogout(Error('offline')));
    expect(await screen.findByText('Uitloggen is niet gelukt. Probeer opnieuw.')).toBeTruthy();
    expect(status).toHaveBeenCalledTimes(before);
    expect(screen.queryByRole('button',{name:'Mijn zoekprofiel'})).toBeNull();
  });

});
