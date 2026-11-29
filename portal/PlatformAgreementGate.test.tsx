// @vitest-environment jsdom
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {describe,it,expect,vi} from 'vitest';
import PlatformAgreementGate from './PlatformAgreementGate';
import type {PlatformTermsResponse,PlatformTermsCommand} from './versionedTermsContract';
const versie='20000000-0000-4000-8000-000000000001',bewijs='20000000-0000-4000-8000-000000000002',hash='a'.repeat(64);
const pending:PlatformTermsResponse={status:'akkoord_verplicht',versie,hash,tekst:'Volledige synthetische overeenkomst',bewijs:null,datum:null,geldigTot:null};
const accepted:PlatformTermsResponse={...pending,status:'geaccepteerd',bewijs,datum:'2026-11-29T12:00:00Z'};
describe('platform NDA onboarding',()=>{
 it('shows complete agreement, requires both declarations and opens offer only on exact server confirmation',async()=>{
  const request=vi.fn(async(c:PlatformTermsCommand)=>c.actie==='lezen'?pending:accepted);
  render(<PlatformAgreementGate request={request}><div>Besloten aanbod</div></PlatformAgreementGate>);
  expect(await screen.findByText(pending.tekst)).toBeTruthy();
  const btn=screen.getByRole('button',{name:'Akkoord bevestigen en doorgaan'}) as HTMLButtonElement;
  expect(btn.disabled).toBe(true);expect(screen.queryByText('Besloten aanbod')).toBeNull();
  const boxes=screen.getAllByRole('checkbox');fireEvent.click(boxes[0]);expect(btn.disabled).toBe(true);fireEvent.click(boxes[1]);expect(btn.disabled).toBe(false);fireEvent.click(btn);
  await screen.findByText('Besloten aanbod');expect(request).toHaveBeenLastCalledWith({actie:'bevestigen',versie,hash,bevoegd:true,akkoord:true});
 });
 it('fails closed on unavailable or mismatched receipt',async()=>{
  const request=vi.fn(async(c:PlatformTermsCommand)=>c.actie==='lezen'?pending:{...accepted,hash:'b'.repeat(64)});
  render(<PlatformAgreementGate request={request}><div>Besloten aanbod</div></PlatformAgreementGate>);
  await screen.findByText(pending.tekst);screen.getAllByRole('checkbox').forEach(x=>fireEvent.click(x));fireEvent.click(screen.getByRole('button',{name:'Akkoord bevestigen en doorgaan'}));
  await waitFor(()=>expect(screen.getByRole('alert')).toBeTruthy());expect(screen.queryByText('Besloten aanbod')).toBeNull();
 });
});
