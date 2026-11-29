import {describe,it,expect} from 'vitest';
import {agreementPolicySchema,agreementGate,type AgreementPolicy} from './agreementPolicy';
const off:AgreementPolicy={nda:{vereist:false},koperfee:{vereist:false}};
describe('independent NDA and buyer fee requirements',()=>{
 it('does not require a buyer fee when explicitly off, including at bid',()=>{
  expect(agreementGate({authorized:true,policy:off,ndaAccepted:false,feeAccepted:false,action:'bod'})).toBe('toegestaan');
  expect(agreementGate({authorized:true,policy:null,ndaAccepted:false,feeAccepted:false,action:'bod'})).toBe('niet_ingesteld');
 });
 it('keeps NDA required independently when fee is off',()=>{
  const policy:AgreementPolicy={...off,nda:{vereist:true,tekst:'Test fixture only'}};
  expect(agreementGate({authorized:true,policy,ndaAccepted:false,feeAccepted:false,action:'brochure'})).toBe('nda_verplicht');
  expect(agreementGate({authorized:true,policy,ndaAccepted:true,feeAccepted:false,action:'bod'})).toBe('toegestaan');
 });
 it('does not infer access, requires fee at chosen stages and rejects hidden terms on disabled setting',()=>{
  const policy=agreementPolicySchema.parse({nda:{vereist:false},koperfee:{vereist:true,tekst:'Test fixture only',voor:['bezichtiging','bod']}});
  expect(agreementGate({authorized:false,policy,ndaAccepted:true,feeAccepted:true,action:'bod'})).toBe('geen_toegang');
  expect(agreementGate({authorized:true,policy,ndaAccepted:false,feeAccepted:false,action:'interesse'})).toBe('toegestaan');
  expect(agreementGate({authorized:true,policy,ndaAccepted:false,feeAccepted:false,action:'bezichtiging'})).toBe('fee_verplicht');
  expect(agreementGate({authorized:true,policy,ndaAccepted:false,feeAccepted:true,action:'bod'})).toBe('toegestaan');
  expect(agreementPolicySchema.safeParse({nda:{vereist:false},koperfee:{vereist:false,tekst:'hidden'}}).success).toBe(false);
  expect(agreementPolicySchema.safeParse({nda:{vereist:false},koperfee:{vereist:true,tekst:'test',voor:['bezichtiging']}}).success).toBe(false);
 });
});
