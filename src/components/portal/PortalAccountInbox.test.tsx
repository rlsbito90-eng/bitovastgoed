import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PortalAccountInbox, { type PortalInboxItem, type PortalContactOptie } from './PortalAccountInbox';
const account:PortalInboxItem={id:'a',status:'in_beoordeling',revision:3,relatieId:null,contactpersoonId:null,naam:'Test investeerder',email:'buyer@example.invalid',emailGeverifieerd:true,koppeling:'uniek_contact'};
const contact:PortalContactOptie={relatieId:'r',contactpersoonId:'c',label:'Test bedrijf — Contact'};
const selectAccount=()=>fireEvent.click(screen.getByRole('button',{name:/Test investeerder/}));
describe('PortalAccountInbox',()=>{
  it('requires explicit selection and confirmation; sends exact account revision',async()=>{
    const onBeoordeel=vi.fn(async()=>({ok:true}));
    render(<PortalAccountInbox accounts={[account]} contactOpties={[contact]} onBeoordeel={onBeoordeel}/>);
    selectAccount();
    expect((screen.getByRole('button',{name:'Goedkeuren'}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('CRM-relatie en contactpersoon'),{target:{value:JSON.stringify(['r','c'])}});
    fireEvent.click(screen.getByRole('button',{name:'Goedkeuren'}));
    expect(onBeoordeel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Bevestigen'}));
    await waitFor(()=>expect(onBeoordeel).toHaveBeenCalledWith({accountId:'a',expectedRevision:3,actie:{type:'goedkeuren',relatieId:'r',contactpersoonId:'c'}}));
    expect(await screen.findByRole('status')).toHaveTextContent('Beoordeling verwerkt.');
  });
  it('blocks approval with unverified email',()=>{
    render(<PortalAccountInbox accounts={[{...account,emailGeverifieerd:false}]} contactOpties={[contact]} onBeoordeel={vi.fn()}/>);
    selectAccount();
    fireEvent.change(screen.getByLabelText('CRM-relatie en contactpersoon'),{target:{value:JSON.stringify(['r','c'])}});
    expect((screen.getByRole('button',{name:'Goedkeuren'}) as HTMLButtonElement).disabled).toBe(true);
  });
  it('rejects stale confirmation after background refresh',()=>{
    const onBeoordeel=vi.fn(async()=>({ok:true}));
    const {rerender}=render(<PortalAccountInbox accounts={[account]} contactOpties={[contact]} onBeoordeel={onBeoordeel}/>);
    selectAccount();
    fireEvent.click(screen.getByRole('button',{name:'Afwijzen'}));
    rerender(<PortalAccountInbox accounts={[{...account,revision:4}]} contactOpties={[contact]} onBeoordeel={onBeoordeel}/>);
    fireEvent.click(screen.getByRole('button',{name:'Bevestigen'}));
    expect(onBeoordeel).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Het dossier is gewijzigd');
  });
});
