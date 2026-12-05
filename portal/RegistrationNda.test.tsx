// @vitest-environment jsdom
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {describe,it,expect,vi} from 'vitest';
import RegistrationNda from './RegistrationNda';
import type {OnboardingCommand,OnboardingResponse} from './onboardingContract';
const versie='20000000-0000-4000-8000-000000000001',bewijs='20000000-0000-4000-8000-000000000002',hash='a'.repeat(64);
const pending:OnboardingResponse={status:'akkoord_verplicht',accountRevision:0,versie,nummer:1,hash,tekst:'Synthetic NDA',geldigTot:null,bewijs:null,datum:null,partij:null,toegang:false};
const partij={naam:'Synthetic Company',adres:'Synthetic address 1',land:'Nederland',registratienummer:'12345678',vertegenwoordiger:'Synthetic Representative'};
function fill(){
 const inputs=screen.getAllByRole('textbox');
 Object.values(partij).forEach((v,i)=>fireEvent.change(inputs[i],{target:{value:v}}));
}
describe('registration NDA',()=>{
 it('requires party details, authority and consent and displays only a pending registration receipt',async()=>{
  const request=vi.fn(async(c:OnboardingCommand):Promise<OnboardingResponse>=>c.actie==='lezen'?pending:{...pending,status:'registratieakkoord',bewijs,datum:'2026-11-30T04:00:00Z',partij:c.partij});
  const download=vi.fn(async()=>{});
  render(<RegistrationNda request={request} download={download}/>);
  await screen.findByText('Synthetic NDA');
  fireEvent.click(screen.getByRole('button',{name:'Volledige overeenkomst downloaden (PDF)'}));
  await waitFor(()=>expect(download).toHaveBeenCalledWith(versie,hash));
  const button=screen.getByRole('button',{name:'Registratieakkoord bevestigen'}) as HTMLButtonElement;
  expect(button.disabled).toBe(true);fill();expect(button.disabled).toBe(true);
  const boxes=screen.getAllByRole('checkbox');fireEvent.click(boxes[0]);expect(button.disabled).toBe(true);fireEvent.click(boxes[1]);expect(button.disabled).toBe(false);
  fireEvent.click(button);await screen.findByText(/Je registratieakkoord is ontvangen/);
  expect(request).toHaveBeenLastCalledWith({actie:'bevestigen',versie,hash,accountRevision:0,partij,bevoegd:true,akkoord:true});
  expect(screen.getByText(/Je hebt nog geen toegang tot vastgoedaanbod/)).toBeTruthy();
 });
 it('shows a correction reason and obtains a fresh consent at the reopened revision',async()=>{
  const request=vi.fn(async(c:OnboardingCommand):Promise<OnboardingResponse>=>c.actie==='lezen'?{...pending,accountRevision:1,correctieReden:'vertegenwoordiger'}:{...pending,status:'registratieakkoord',accountRevision:1,bewijs,datum:'2026-11-30T04:00:00Z',partij:c.partij});
  render(<RegistrationNda request={request} download={vi.fn(async()=>{})}/>);
  await screen.findByText(/Je registratie is ter correctie teruggegeven/);
  const button=screen.getByRole('button',{name:'Registratieakkoord bevestigen'}) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  fill();screen.getAllByRole('checkbox').forEach(x=>fireEvent.click(x));fireEvent.click(button);
  await screen.findByText(/Je registratieakkoord is ontvangen/);
  expect(request).toHaveBeenLastCalledWith({actie:'bevestigen',versie,hash,accountRevision:1,partij,bevoegd:true,akkoord:true});
 });
 it('rejects a response for another party',async()=>{
  const request=vi.fn(async(c:OnboardingCommand):Promise<OnboardingResponse>=>c.actie==='lezen'?pending:{...pending,status:'registratieakkoord',bewijs,datum:'2026-11-30T04:00:00Z',partij:{...c.partij,naam:'Other'}});
  render(<RegistrationNda request={request} download={vi.fn(async()=>{})}/>);
  await screen.findByText('Synthetic NDA');fill();screen.getAllByRole('checkbox').forEach(x=>fireEvent.click(x));fireEvent.click(screen.getByRole('button',{name:'Registratieakkoord bevestigen'}));
  await waitFor(()=>expect(screen.getByRole('alert')).toBeTruthy());expect(screen.queryByText(/Je registratieakkoord is ontvangen/)).toBeNull();
 });
});
