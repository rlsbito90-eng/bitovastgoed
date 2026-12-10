// @vitest-environment jsdom
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import {describe,it,expect,vi,afterEach} from 'vitest';
import RegistrationProofLinks from './RegistrationProofLinks';
import {receiptRow,type ReceiptPage} from './receiptContract';
import {addRegistrationProofRefs} from '../src/lib/portal/server/pilotRegistrationProofRefs';
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const datum='2026-12-10T00:00:00Z';
const item={bewijs:id(5),ndaBewijs:id(4),datum,termsVersion:1,privacyVersion:2};
const party={naam:'Fictief BV',adres:'Testadres',land:'Nederland',registratienummer:'12345678',vertegenwoordiger:'Testpersoon'};
const row=receiptRow.parse({bewijs:id(3),soort:'platform_nda',objectId:null,voorwaardenId:id(2),versie:1,hash:'a'.repeat(64),tekst:'NDA',partij:party.naam,contact:party.vertegenwoordiger,datum,bevoegd:true,ingetrokken:false,registratie:{bewijs:id(4),partij:party,gecontroleerdOp:datum}});
afterEach(cleanup);
describe('legal registration proof links and enrichment',()=>{
 it('does not display a download without verified metadata or callback',()=>{
  const download=vi.fn(async()=>{});const r=render(<RegistrationProofLinks items={undefined} download={download}/>);
  expect(screen.queryByRole('button')).toBeNull();r.rerender(<RegistrationProofLinks items={[item]}/>);expect(screen.queryByRole('button')).toBeNull();
 });
 it('downloads the combined evidence ID, not the NDA receipt',async()=>{
  const download=vi.fn(async()=>{});render(<RegistrationProofLinks items={[item]} download={download}/>);
  fireEvent.click(screen.getByRole('button',{name:'Registratiebewijs downloaden'}));
  await waitFor(()=>expect(download).toHaveBeenCalledWith(id(5)));expect(download).not.toHaveBeenCalledWith(id(4));
 });
 it('shows a safe error after rejection',async()=>{
  render(<RegistrationProofLinks items={[item]} download={async()=>{throw Error('denied');}}/>);
  fireEvent.click(screen.getByRole('button'));expect(await screen.findByRole('alert')).toBeTruthy();
 });
 it('only enriches authorized linked platform rows and rejects mismatched or duplicate references',async()=>{
  const page:ReceiptPage={items:[row],nextCursor:null};const load=vi.fn(async()=>[item]);
  expect((await addRegistrationProofRefs(page,load)).items[0].juridischeBewijzen).toEqual([item]);expect(load).toHaveBeenCalledWith(id(4));
  await expect(addRegistrationProofRefs(page,async()=>[{...item,ndaBewijs:id(9)}])).rejects.toThrow();
  await expect(addRegistrationProofRefs(page,async()=>[item,item])).rejects.toThrow();
  await expect(addRegistrationProofRefs({items:[{...row,juridischeBewijzen:[item]}],nextCursor:null},load)).rejects.toThrow();
  expect(receiptRow.safeParse({...row,registratie:undefined,juridischeBewijzen:[item]}).success).toBe(false);
 });
});
