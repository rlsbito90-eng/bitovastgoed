// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakFreshAdminPorts,ADMIN_SQL} from './freshAdminPorts';
import type {OnboardingReviewCommand} from '../onboardingReviewClient';
const actor='00000000-0000-4000-8000-000000000001',id='00000000-0000-4000-8000-000000000010';
const issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
const approval:OnboardingReviewCommand={actie:'goedkeuren',accountId:id,expectedRevision:2,bewijs:id,relatieId:id,contactpersoonId:id,partij:{naam:'Fixture BV',registratienummer:'12345678',adres:'Test 1',land:'Nederland',vertegenwoordiger:'Fixture'},bevoegdheidGecontroleerd:true,partijGecontroleerd:true,referentie:'synthetic'};
function setup(){
 const db=()=>({query:vi.fn(async(_sql:string,_values:readonly(string|number|boolean|null)[]):Promise<{rows:{result:unknown}[]}>=>({rows:[{result:{ok:true}}]}))});
 const accountDb=db(),legalDb=db(),mandateDb=db(),sellerDb=db();
 const lookup=vi.fn(async()=>({issuer,subject:'fixture',emailVerified:true,email:' Person@Example.Invalid '}));
 const admin=maakFreshAdminPorts({externalIssuer:issuer,accountDb,legalDb,mandateDb,sellerDb,lookup});
 return {admin,accountDb,legalDb,mandateDb,sellerDb,lookup};
}
describe('fresh internal transports',()=>{
 it('binds review to the current provider identity and never calls boolean approval',async()=>{
  const s=setup();s.accountDb.query.mockResolvedValueOnce({rows:[{result:{issuer,subject:'fixture'}}]});
  await s.admin.review(actor,approval);
  expect(s.accountDb.query).toHaveBeenNthCalledWith(1,ADMIN_SQL.reviewIdentity,[actor,id,2]);
  const {actie,...body}=approval;
  expect(s.accountDb.query).toHaveBeenNthCalledWith(2,ADMIN_SQL.approve,[actor,JSON.stringify(body),'person@example.invalid']);
  expect(s.lookup).toHaveBeenCalledWith(issuer,'fixture');
 });
 it('denies provider mismatches without performing approval',async()=>{
  const s=setup();s.accountDb.query.mockResolvedValueOnce({rows:[{result:{issuer,subject:'fixture'}}]});
  s.lookup.mockResolvedValueOnce({issuer,subject:'different',emailVerified:true,email:'person@example.invalid'});
  await expect(s.admin.review(actor,approval)).rejects.toMatchObject({code:'42501'});
  expect(s.accountDb.query).toHaveBeenCalledTimes(1);
 });
 it('keeps internal legal and seller requests separate',async()=>{
  const s=setup();await s.admin.legal.platformActivation(actor,{actie:'lezen'});
  expect(s.legalDb.query).toHaveBeenCalledWith(ADMIN_SQL.activationStatus,[actor]);
  await s.admin.invite(actor,{actie:'lezen',objectId:id},null);
  expect(s.mandateDb.query).toHaveBeenCalledWith(ADMIN_SQL.invite,[actor,JSON.stringify({actie:'lezen',objectId:id}),null]);
  await s.admin.seller('a'.repeat(64),{actie:'lezen'});
  expect(s.sellerDb.query).toHaveBeenCalledWith(ADMIN_SQL.seller,['a'.repeat(64),'{"actie":"lezen"}']);
  expect(s.accountDb.query).not.toHaveBeenCalled();
  expect(()=>s.admin.invite(actor,{actie:'lezen',objectId:id},'a'.repeat(64))).toThrow();
  expect(()=>maakFreshAdminPorts({externalIssuer:issuer,accountDb:s.accountDb,legalDb:s.accountDb,mandateDb:s.mandateDb,sellerDb:s.sellerDb,lookup:s.lookup})).toThrow();
 });
});
