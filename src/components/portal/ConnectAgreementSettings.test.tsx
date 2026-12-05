import {render,screen,fireEvent} from '@testing-library/react';
import {describe,it,expect} from 'vitest';
import {useState} from 'react';
import ConnectAgreementSettings from './ConnectAgreementSettings';
import {maakAgreementConcept} from '@/lib/portal/agreementPolicy';
function Demo(){const [draft,setDraft]=useState(()=>maakAgreementConcept());return <ConnectAgreementSettings value={draft} onChange={setDraft}/>;}
describe('buyer fee switch',()=>{
 it('defaults on and can independently be switched off',()=>{
  render(<Demo/>);
  const fee=screen.getByRole('switch',{name:'Feebevestiging koper vereist'});
  const nda=screen.getByRole('switch',{name:'NDA vereist'});
  expect(fee.getAttribute('aria-checked')).toBe('true');
  expect(nda.getAttribute('aria-checked')).toBe('false');
  fireEvent.click(fee);
  expect(fee.getAttribute('aria-checked')).toBe('false');
  expect(nda.getAttribute('aria-checked')).toBe('false');
  expect(screen.queryByLabelText('Feevoorwaarden koper')).toBeNull();
  fireEvent.click(nda);
  expect(nda.getAttribute('aria-checked')).toBe('true');
  expect(fee.getAttribute('aria-checked')).toBe('false');
 });
});
