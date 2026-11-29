import {describe,it,expect} from 'vitest';
import {versionedAgreementGate,hasCurrentAgreement,type AgreementVersion,type AgreementEvidence,type VersionedPolicy} from './agreementVersioning';
const now=Date.parse('2026-11-29T12:00:00Z');
const identity={accountId:'account',relationId:'relation',contactId:'contact'};
const from='2026-11-01T00:00:00Z';
const version=(kind:AgreementVersion['kind'],versionId:string,hashChar='a'):AgreementVersion=>({
 kind,objectId:kind==='platform_nda'?null:'object',versionId,termsHash:hashChar.repeat(64),validFrom:from,validUntil:null,revokedAt:null
} as AgreementVersion);
const platform=version('platform_nda','platform-1');
const nda=version('object_nda','nda-1');
const fee=version('buyer_fee','fee-1');
const evidence=(v:AgreementVersion):AgreementEvidence=>({...v,...identity,acceptedAt:'2026-11-02T00:00:00Z',authorityAttested:true});
const policy:VersionedPolicy={objectId:'object',publicationRevision:8,platformNda:platform,additionalNda:nda,buyerFee:fee,feeActions:['bod']};
const base={authorized:true,objectId:'object',currentRevision:8,requestedRevision:8,policy,identity,evidence:[platform,nda,fee].map(evidence),action:'bod' as const,now};
describe('independent agreement versions',()=>{
 it('reuses unchanged agreements across republication without reopening old content',()=>{
  expect(versionedAgreementGate(base)).toBe('toegestaan');
  expect(versionedAgreementGate({...base,currentRevision:9,requestedRevision:9,policy:{...policy,publicationRevision:9}})).toBe('toegestaan');
  expect(versionedAgreementGate({...base,currentRevision:9,policy:{...policy,publicationRevision:9}})).toBe('geen_toegang');
  expect(versionedAgreementGate({...base,authorized:false})).toBe('geen_toegang');
 });
 it('requires only the independently changed fee or supplemental NDA',()=>{
  expect(versionedAgreementGate({...base,policy:{...policy,buyerFee:version('buyer_fee','fee-2')}})).toBe('fee_verplicht');
  expect(versionedAgreementGate({...base,action:'detail',policy:{...policy,buyerFee:version('buyer_fee','fee-2')}})).toBe('toegestaan');
  expect(versionedAgreementGate({...base,policy:{...policy,additionalNda:version('object_nda','nda-2')}})).toBe('object_nda_verplicht');
  expect(versionedAgreementGate({...base,policy:{...policy,platformNda:version('platform_nda','platform-2')}})).toBe('platform_nda_verplicht');
 });
 it('requires platform NDA even with explicit object NDA and fee opt-out',()=>{
  const waived={...policy,additionalNda:null,buyerFee:null,feeActions:[]};
  expect(versionedAgreementGate({...base,policy:waived,evidence:[]})).toBe('platform_nda_verplicht');
  expect(versionedAgreementGate({...base,policy:waived,evidence:[evidence(platform)]})).toBe('toegestaan');
  expect(versionedAgreementGate({...base,policy:null})).toBe('niet_ingesteld');
 });
 it('denies foreign scope, identity, invalid dates, changed hash and withdrawn evidence',()=>{
  for(const e of [
   {...evidence(fee),objectId:'other'},{...evidence(fee),accountId:'other'},
   {...evidence(fee),relationId:'other'},{...evidence(fee),contactId:'other'},
   {...evidence(fee),termsHash:'b'.repeat(64)},{...evidence(fee),authorityAttested:false},
   {...evidence(fee),acceptedAt:'invalid'},{...evidence(fee),acceptedAt:'2026-10-01T00:00:00Z'},
   {...evidence(fee),validUntil:'2026-11-29T12:00:00Z'},{...evidence(fee),revokedAt:from}
  ] as AgreementEvidence[])expect(hasCurrentAgreement(fee,identity,[e],now)).toBe(false);
  expect(versionedAgreementGate({...base,policy:{...policy,buyerFee:{...fee,objectId:'other'} as AgreementVersion}})).toBe('niet_ingesteld');
  expect(versionedAgreementGate({...base,policy:{...policy,platformNda:{...platform,revokedAt:from}}})).toBe('niet_ingesteld');
 });
});
