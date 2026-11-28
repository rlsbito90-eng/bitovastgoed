import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PortalApp from '../../../portal/PortalApp';
import type { PortalAuth } from '../../../portal/authClient';

function adapter():PortalAuth {
  return {requestLink:vi.fn(async()=>{}),status:vi.fn(async()=>null),signOut:vi.fn(async()=>{}),subscribe:vi.fn(()=>()=>{})};
}
describe('isolated portal access screens',()=>{
  it('does not offer signup when disabled',()=>{
    render(<PortalApp auth={null}/>);
    expect(screen.getByText('De investeerdersomgeving is nog niet geopend.')).toBeTruthy();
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
    fireEvent.click(screen.getByRole('button',{name:'Toegang aanvragen'}));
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
});
