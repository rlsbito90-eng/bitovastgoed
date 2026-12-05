// @vitest-environment jsdom
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {describe,it,expect,vi} from 'vitest';
import OnboardingReviewPanel from './OnboardingReviewPanel';
const id='20000000-0000-4000-8000-000000000001',proofId='20000000-0000-4000-8000-000000000002',termsId='20000000-0000-4000-8000-000000000003',finalId='20000000-0000-4000-8000-000000000004',rel='20000000-0000-4000-8000-000000000005',contactId='20000000-0000-4000-8000-000000000006',datum='2026-11-30T04:00:00Z';
const partij={naam:'Synthetic Company',adres:'Synthetic address 1',land:'Nederland',registratienummer:'12345678',vertegenwoordiger:'Synthetic Representative'};
const proof={id:proofId,partij,versie:termsId,hash:'a'.repeat(64),datum,actueel:true};
const contact={relatieId:rel,contactpersoonId:contactId,label:'Synthetic Company / Representative'};
describe('internal onboarding review',()=>{
 it('requires current proof, exact party and explicit independent verification',async()=>{
  const client={read:vi.fn(async()=>({accountId:id,revision:0,bewijs:proof})),approve:vi.fn(async()=>({accountId:id,revision:1,status:'goedgekeurd' as const,registratiebewijs:proofId,akkoordbewijs:finalId,akkoordOp:datum}))};
  const onApproved=vi.fn();
  render(<OnboardingReviewPanel client={client} accountId={id} revision={0} contact={contact} emailVerified disabled={false} onApproved={onApproved}/>);
  fireEvent.click(screen.getByRole('button',{name:'Registratiebewijs laden'}));await screen.findByText('Actuele NDA aanvaard');
  const button=screen.getByRole('button',{name:'Account goedkeuren en akkoord koppelen'}) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  screen.getAllByRole('checkbox').forEach(c=>fireEvent.click(c));expect(button.disabled).toBe(true);
  fireEvent.change(screen.getByRole('textbox',{name:'Controle-/bewijsreferentie'}),{target:{value:'Synthetic manual verification'}});expect(button.disabled).toBe(false);
  fireEvent.click(button);await waitFor(()=>expect(onApproved).toHaveBeenCalledTimes(1));
  expect(client.approve).toHaveBeenCalledWith({actie:'goedkeuren',accountId:id,expectedRevision:0,bewijs:proofId,relatieId:rel,contactpersoonId:contactId,partij,bevoegdheidGecontroleerd:true,partijGecontroleerd:true,referentie:'Synthetic manual verification'});
 });
 it('requests a correction only after an explicit reason and reference',async()=>{
  const client={read:vi.fn(async()=>({accountId:id,revision:0,bewijs:proof})),approve:vi.fn(),correct:vi.fn(async()=>({accountId:id,revision:1,status:'in_beoordeling' as const,vervangenBewijs:proofId,correctie:finalId}))};
  const onCorrected=vi.fn();
  render(<OnboardingReviewPanel client={client} accountId={id} revision={0} contact={contact} emailVerified disabled={false} onCorrected={onCorrected}/>);
  fireEvent.click(screen.getByRole('button',{name:'Registratiebewijs laden'}));await screen.findByText('Actuele NDA aanvaard');
  fireEvent.click(screen.getByRole('button',{name:'Registratie ter correctie teruggeven'}));
  const confirm=screen.getByRole('button',{name:'Correctie bevestigen'}) as HTMLButtonElement;
  expect(confirm.disabled).toBe(true);
  fireEvent.change(screen.getByRole('combobox',{name:'Reden'}),{target:{value:'vertegenwoordiger'}});
  fireEvent.change(screen.getByRole('textbox',{name:'Interne correctiereferentie'}),{target:{value:'Synthetic independent check'}});
  fireEvent.click(confirm);await waitFor(()=>expect(onCorrected).toHaveBeenCalledTimes(1));
  expect(client.correct).toHaveBeenCalledWith({actie:'correctie',accountId:id,expectedRevision:0,bewijs:proofId,reden:'vertegenwoordiger',referentie:'Synthetic independent check'});
  expect(client.approve).not.toHaveBeenCalled();
 });
 it('requires explicit replacement consent for the exact earlier proof',async()=>{
  const vervanging={akkoordbewijs:finalId,relatieId:rel,contactpersoonId:contactId,bewijsrevisie:1,zelfdePartij:true};
  const client={read:vi.fn(async()=>({accountId:id,revision:3,bewijs:proof,vervanging})),approve:vi.fn(async()=>({accountId:id,revision:4,status:'goedgekeurd' as const,registratiebewijs:proofId,akkoordbewijs:termsId,akkoordOp:datum}))};
  render(<OnboardingReviewPanel client={client} accountId={id} revision={3} contact={contact} emailVerified disabled={false}/>);
  fireEvent.click(screen.getByRole('button',{name:'Registratiebewijs laden'}));await screen.findByText('Bestaand akkoordbewijs · revisie 1');
  const button=screen.getByRole('button',{name:'Account goedkeuren en akkoord koppelen'}) as HTMLButtonElement;
  const boxes=screen.getAllByRole('checkbox');fireEvent.click(boxes[0]);fireEvent.click(boxes[1]);
  fireEvent.change(screen.getByRole('textbox',{name:'Controle-/bewijsreferentie'}),{target:{value:'Synthetic renewed review'}});expect(button.disabled).toBe(true);
  fireEvent.click(boxes[2]);expect(button.disabled).toBe(false);fireEvent.click(button);
  await waitFor(()=>expect(client.approve).toHaveBeenCalledWith({actie:'goedkeuren',accountId:id,expectedRevision:3,bewijs:proofId,relatieId:rel,contactpersoonId:contactId,partij,bevoegdheidGecontroleerd:true,partijGecontroleerd:true,referentie:'Synthetic renewed review',vervangAkkoordbewijs:finalId}));
 });
 it('blocks replacement when party details changed',async()=>{
  const client={read:vi.fn(async()=>({accountId:id,revision:3,bewijs:proof,vervanging:{akkoordbewijs:finalId,relatieId:rel,contactpersoonId:contactId,bewijsrevisie:1,zelfdePartij:false}})),approve:vi.fn()};
  render(<OnboardingReviewPanel client={client} accountId={id} revision={3} contact={contact} emailVerified disabled={false}/>);
  fireEvent.click(screen.getByRole('button',{name:'Registratiebewijs laden'}));await screen.findByText(/Partijgegevens gewijzigd/);
  screen.getAllByRole('checkbox').forEach(x=>fireEvent.click(x));
  fireEvent.change(screen.getByRole('textbox',{name:'Controle-/bewijsreferentie'}),{target:{value:'Synthetic renewed review'}});
  expect((screen.getByRole('button',{name:'Account goedkeuren en akkoord koppelen'}) as HTMLButtonElement).disabled).toBe(true);expect(client.approve).not.toHaveBeenCalled();
 });
 it('blocks an outdated NDA even with selected CRM contact',async()=>{
  const client={read:vi.fn(async()=>({accountId:id,revision:0,bewijs:{...proof,actueel:false}})),approve:vi.fn()};
  render(<OnboardingReviewPanel client={client} accountId={id} revision={0} contact={contact} emailVerified disabled={false}/>);
  fireEvent.click(screen.getByRole('button',{name:'Registratiebewijs laden'}));await screen.findByText('NDA verouderd. Nieuw akkoord vereist.');
  expect((screen.getByRole('button',{name:'Account goedkeuren en akkoord koppelen'}) as HTMLButtonElement).disabled).toBe(true);expect(client.approve).not.toHaveBeenCalled();
 });
});
