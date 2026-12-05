// @vitest-environment jsdom
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {describe,it,expect,vi} from 'vitest';
import AccountReactivationPanel from './AccountReactivationPanel';
const accountId='20000000-0000-4000-8000-000000000001',registratiebewijs='20000000-0000-4000-8000-000000000002',akkoordbewijs='20000000-0000-4000-8000-000000000003',relatieId='20000000-0000-4000-8000-000000000004',contactpersoonId='20000000-0000-4000-8000-000000000005',versie='20000000-0000-4000-8000-000000000006',heractivatie='20000000-0000-4000-8000-000000000007',datum='2026-11-30T04:00:00Z';
const partij={naam:'Synthetic Company',adres:'Synthetic address',land:'Nederland',registratienummer:'12345678',vertegenwoordiger:'Synthetic Representative'};
const proof={registratiebewijs,akkoordbewijs,relatieId,contactpersoonId,partij,datum,versie,hash:'a'.repeat(64)};
describe('account reactivation review',()=>{
 it('requires explicit fresh review and reference without requesting new investor consent',async()=>{
  const client={readReactivation:vi.fn(async()=>({accountId,revision:2,bewijs:proof})),reactivate:vi.fn(async()=>({accountId,revision:3,status:'goedgekeurd' as const,registratiebewijs,akkoordbewijs,akkoordOp:datum,heractivatie}))};
  const onReactivated=vi.fn();
  render(<AccountReactivationPanel client={client} accountId={accountId} revision={2} emailVerified disabled={false} onReactivated={onReactivated}/>);
  fireEvent.click(screen.getByRole('button',{name:'Bestaand akkoord controleren'}));await screen.findByText('Synthetic Company');
  const button=screen.getByRole('button',{name:'Toegang heractiveren'}) as HTMLButtonElement;
  expect(button.disabled).toBe(true);fireEvent.click(screen.getByRole('checkbox'));expect(button.disabled).toBe(true);
  fireEvent.change(screen.getByRole('textbox',{name:'Controle-/bewijsreferentie'}),{target:{value:'Synthetic renewed check'}});expect(button.disabled).toBe(false);
  fireEvent.click(button);await waitFor(()=>expect(onReactivated).toHaveBeenCalledTimes(1));
  expect(client.reactivate).toHaveBeenCalledWith({actie:'heractiveren',accountId,expectedRevision:2,registratiebewijs,akkoordbewijs,relatieId,contactpersoonId,partij,ongewijzigdGecontroleerd:true,referentie:'Synthetic renewed check'});
 });
 it('keeps access suspended if no proof can be reused',async()=>{
  const client={readReactivation:vi.fn(async()=>({accountId,revision:2,bewijs:null})),reactivate:vi.fn()};
  render(<AccountReactivationPanel client={client} accountId={accountId} revision={2} emailVerified disabled={false}/>);
  fireEvent.click(screen.getByRole('button',{name:'Bestaand akkoord controleren'}));await screen.findByText(/Geen herbruikbaar actueel akkoord/);
  expect(screen.queryByRole('button',{name:'Toegang heractiveren'})).toBeNull();expect(client.reactivate).not.toHaveBeenCalled();
 });
});
