// @vitest-environment jsdom
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {describe,it,expect,vi} from 'vitest';
import VersionedObjectAgreement from './VersionedObjectAgreement';
import type {ObjectTermsResponse,ObjectTermsCommand} from './versionedTermsContract';
const id='20000000-0000-4000-8000-000000000001',versie='20000000-0000-4000-8000-000000000002',bewijs='20000000-0000-4000-8000-000000000003',hash='a'.repeat(64);
const pending:ObjectTermsResponse={id,revision:4,soort:'buyer_fee',status:'akkoord_verplicht',versie,hash,tekst:'Synthetic fee conditions',bewijs:null,datum:null,nummer:1,percentageBp:150};
const accepted:ObjectTermsResponse={...pending,status:'geaccepteerd',bewijs,datum:'2026-11-29T12:00:00Z'};
describe('versioned buyer fee confirmation',()=>{
 it('shows exact fee, requires authority and consent, and refreshes gates only after server confirmation',async()=>{
  const request=vi.fn(async(c:ObjectTermsCommand)=>c.actie==='lezen'?pending:accepted),onConfirmed=vi.fn();
  render(<VersionedObjectAgreement request={request} id={id} revision={4} kind="buyer_fee" onConfirmed={onConfirmed}/>);
  expect(await screen.findByText('1,5% excl. btw')).toBeTruthy();
  const btn=screen.getByRole('button',{name:'Koperfee bevestigen'}) as HTMLButtonElement;
  expect(btn.disabled).toBe(true);fireEvent.click(screen.getAllByRole('checkbox')[0]);expect(btn.disabled).toBe(true);fireEvent.click(screen.getAllByRole('checkbox')[1]);fireEvent.click(btn);
  await waitFor(()=>expect(onConfirmed).toHaveBeenCalledTimes(1));
  expect(request).toHaveBeenLastCalledWith({actie:'bevestigen',id,revision:4,soort:'buyer_fee',versie,hash,bevoegd:true,akkoord:true});expect(screen.getByText('1,5% excl. btw')).toBeTruthy();
 });
 it('does not refresh action gates on a stale proof',async()=>{
  const request=vi.fn(async(c:ObjectTermsCommand)=>c.actie==='lezen'?pending:{...accepted,hash:'b'.repeat(64)}),onConfirmed=vi.fn();
  render(<VersionedObjectAgreement request={request} id={id} revision={4} kind="buyer_fee" onConfirmed={onConfirmed}/>);
  await screen.findByText(pending.tekst);screen.getAllByRole('checkbox').forEach(x=>fireEvent.click(x));fireEvent.click(screen.getByRole('button',{name:'Koperfee bevestigen'}));
  await waitFor(()=>expect(screen.getByRole('alert')).toBeTruthy());expect(onConfirmed).not.toHaveBeenCalled();
 });
});
