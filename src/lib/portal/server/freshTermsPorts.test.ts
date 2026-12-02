// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakFreshTermsPorts,FRESH_TERMS_SQL,FRESH_ONBOARDING_SQL} from './freshTermsPorts';
const issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
const identity={issuer,subject:'fixture',emailVerified:true};
function setup(){
 const termsDb={query:vi.fn(async(_sql:string,_values:readonly string[])=>({rows:[{result:{ok:true}}]}))};
 const onboardingDb={query:vi.fn(async(_sql:string,_values:readonly string[])=>({rows:[{result:{ok:true}}]}))};
 const lookup=vi.fn(async()=>({...identity,email:' Person@Example.Invalid '}));
 const ports=maakFreshTermsPorts({externalIssuer:issuer,termsDb,onboardingDb,lookup});
 return {termsDb,onboardingDb,lookup,ports};
}
describe('fresh legal transport',()=>{
 it('passes current provider email only to the exact-email legal wrapper',async()=>{
  const s=setup();
  expect(await s.ports.platform(identity,{actie:'lezen'})).toEqual({ok:true});
  expect(s.termsDb.query).toHaveBeenCalledWith(FRESH_TERMS_SQL,[issuer,'fixture','person@example.invalid','platform','{"actie":"lezen"}']);
  await s.ports.onboarding(identity,{actie:'lezen'});
  expect(s.onboardingDb.query).toHaveBeenCalledWith(FRESH_ONBOARDING_SQL,[issuer,'fixture','{"actie":"lezen"}']);
  expect(s.termsDb.query).toHaveBeenCalledTimes(1);
 });
 it('fails closed on current provider mismatch, stale verification and ambiguous response',async()=>{
  const s=setup();
  s.lookup.mockResolvedValueOnce({...identity,subject:'different',email:'person@example.invalid'});
  await expect(s.ports.platform(identity,{actie:'lezen'})).rejects.toMatchObject({code:'42501'});
  await expect(s.ports.onboarding({...identity,emailVerified:false},{actie:'lezen'})).rejects.toMatchObject({code:'42501'});
  expect(s.termsDb.query).not.toHaveBeenCalled();expect(s.onboardingDb.query).not.toHaveBeenCalled();
  s.termsDb.query.mockResolvedValueOnce({rows:[]});
  await expect(s.ports.platform(identity,{actie:'lezen'})).rejects.toThrow('Invalid legal response');
 });
 it('rejects shared legal database ports',()=>{
  const s=setup();
  expect(()=>maakFreshTermsPorts({externalIssuer:issuer,termsDb:s.termsDb,onboardingDb:s.termsDb,lookup:s.lookup})).toThrow('Missing isolated legal ports');
 });
});
