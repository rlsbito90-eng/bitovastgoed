import {describe,it,expect} from 'vitest';
import {reviewPublicationRole,reviewBidRole,reviewRoleFeeSuggestion,type BrokerageRoleFacts,type BuyerRoleFacts} from './brokerageRolePolicyReview';
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const objectId=id(1),sellerId=id(2),buyerId=id(3),termsVersionId=id(4);
const proof=(partyId:string,referenceId:string)=>({objectId,roleRevision:1,partyId,referenceId,verified:true as const});
const seller:BrokerageRoleFacts={objectId,revision:1,sellerId,role:'verkoper',choiceConfirmed:true,conflictReviewed:true,changePending:false,publicationPermission:proof(sellerId,id(5)),sellerEngagement:proof(sellerId,id(6)),sellerFee:proof(sellerId,id(7)),incompatibleSellerObligation:false,incompatibleBuyerObligation:false,buyerFeeRequired:false,buyerTermsVersionId:null};
const buyer:BrokerageRoleFacts={...seller,role:'koper',sellerEngagement:null,sellerFee:null,buyerFeeRequired:true,buyerTermsVersionId:termsVersionId};
const free:BuyerRoleFacts={partyId:buyerId,engagement:null,fee:null};
const engaged:BuyerRoleFacts={partyId:buyerId,engagement:proof(buyerId,id(8)),fee:{...proof(buyerId,id(9)),termsVersionId}};
describe('one-sided brokerage role review',()=>{
 it('permits publication under seller-side instruction and no buyer fee',()=>{
  expect(reviewPublicationRole(seller)).toBe('toegestaan');
  expect(reviewBidRole(seller,free)).toBe('toegestaan');
  expect(reviewBidRole(seller,engaged)).toBe('tegenstrijdige_opdracht');
  expect(reviewPublicationRole({...seller,buyerFeeRequired:true})).toBe('koperfee_onjuist');
  expect(reviewPublicationRole({...seller,sellerEngagement:null})).toBe('verkopersopdracht_verplicht');
  expect(reviewPublicationRole({...seller,sellerFee:null})).toBe('verkopersfee_verplicht');
  expect(reviewPublicationRole({...seller,incompatibleBuyerObligation:true})).toBe('tegenstrijdige_opdracht');
 });
 it('permits buyer-side publication without an identified buyer; requires that buyer’s own current engagement and exact fee before bid',()=>{
  expect(reviewPublicationRole(buyer)).toBe('toegestaan');
  expect(reviewBidRole(buyer,free)).toBe('koperopdracht_verplicht');
  expect(reviewBidRole(buyer,{...engaged,fee:null})).toBe('koperfee_verplicht');
  expect(reviewBidRole(buyer,engaged)).toBe('toegestaan');
  expect(reviewBidRole(buyer,{...engaged,partyId:id(10)})).toBe('koperopdracht_verplicht');
  expect(reviewBidRole(buyer,{...engaged,fee:{...engaged.fee!,termsVersionId:id(10)}})).toBe('koperfee_verplicht');
  expect(reviewPublicationRole({...buyer,sellerEngagement:seller.sellerEngagement})).toBe('tegenstrijdige_opdracht');
  expect(reviewPublicationRole({...buyer,sellerFee:seller.sellerFee})).toBe('tegenstrijdige_opdracht');
  expect(reviewPublicationRole({...buyer,incompatibleSellerObligation:true})).toBe('tegenstrijdige_opdracht');
  expect(reviewPublicationRole({...buyer,buyerTermsVersionId:null})).toBe('koperfee_onjuist');
 });
 it('fails closed on unknown roles, stale or cross-object evidence, and role changes',()=>{
  for(const x of [undefined,{}, {...seller,role:'beide'}, {...seller,role:'onbekend'},{...seller,choiceConfirmed:false}])expect(reviewPublicationRole(x)).toBe('rol_niet_bevestigd');
  expect(reviewPublicationRole({...seller,conflictReviewed:false})).toBe('herbeoordeling_verplicht');
  expect(reviewPublicationRole({...seller,changePending:true})).toBe('herbeoordeling_verplicht');
  expect(reviewPublicationRole({...seller,revision:2})).toBe('publicatietoestemming_verplicht');
  expect(reviewPublicationRole({...seller,publicationPermission:{...seller.publicationPermission!,objectId:id(10)}})).toBe('publicatietoestemming_verplicht');
  expect(reviewBidRole(buyer,{...engaged,engagement:{...engaged.engagement!,roleRevision:2}})).toBe('koperopdracht_verplicht');
 });
 it('uses the existing commercial scale only as a suggestion on a selected side',()=>{
  for(const role of ['koper','verkoper']){
   expect(reviewRoleFeeSuggestion(role,999999)).toEqual({payerSide:role,percentageBp:200});
   expect(reviewRoleFeeSuggestion(role,1000000)).toEqual({payerSide:role,percentageBp:150});
   expect(reviewRoleFeeSuggestion(role,5000000)).toEqual({payerSide:role,percentageBp:100});
  }
  expect(reviewRoleFeeSuggestion('onbekend',1000000)).toBeNull();
  expect(reviewRoleFeeSuggestion('koper',null)).toBeNull();
 });
});
