import { describe, it, expect } from 'vitest';
import { assessBitoStandard, weights } from './bitoStandardScoringReview.mjs';
import { isObjectAanbiederRelatie } from './objectAanbiederUitsluiting';
const d=(id,family,status='passend',importance='voorkeur')=>({id,family,status,importance});
const core=[d('plaats','locatie'),d('type','vastgoed'),d('strategie','strategie'),d('prijs','budget','afwijkend'),d('bar','rendement')];
describe('Bito standard scoring review',()=>{
 it('uses the approved weights and order',()=>{
  expect(Object.values(weights)).toEqual([30,20,20,15,10,5,0,0]);
  expect(Object.values(weights).reduce((a,b)=>a+b,0)).toBe(100);
 });
 it('separates score from weighted coverage',()=>{
  expect(assessBitoStandard(core)).toMatchObject({score:92,coverage:95,positive:87.5});
 });
 it('blocks hard financing conflicts even at zero weight',()=>{
  expect(assessBitoStandard([...core,d('fin','financiering','afwijkend','hard')])).toMatchObject({score:92,qualification:'harde_afwijking',hardConflicts:['fin']});
 });
 it('requires review of unverified hard conditions',()=>{
  expect(assessBitoStandard([...core,d('fin','financiering','onbekend','hard')])).toMatchObject({qualification:'controle_nodig'});
 });
 it('does not score sparse evidence',()=>{
  expect(assessBitoStandard(core.slice(0,2))).toMatchObject({score:null,coverage:50});
 });
 it('does not multiply the supplemental 5 percent',()=>{
  expect(assessBitoStandard([...core,d('bouw','objectkenmerken'),d('erfpacht','eigendom'),d('vergunning','planologie')])).toMatchObject({score:93,coverage:100,positive:92.5});
 });
 it('does not treat partially unknown supplemental evidence as fully known',()=>{
  expect(assessBitoStandard([...core,d('bouw','objectkenmerken'),d('erfpacht','eigendom','onbekend')])).toMatchObject({coverage:95});
 });
 it('excludes explicit no preference from the denominator',()=>{
  expect(assessBitoStandard([...core,d('bouw','objectkenmerken','niet_van_toepassing','geen_voorkeur')])).toMatchObject({coverage:100,applicableWeight:95});
 });
 it('preserves hard risks even without scoring weight',()=>{
  expect(assessBitoStandard([...core,d('risk','risico','afwijkend','hard')])).toMatchObject({qualification:'harde_afwijking'});
 });
 it('rejects duplicate criterion IDs',()=>expect(()=>assessBitoStandard([core[0],core[0]])).toThrow());
});
describe('existing object-specific seller exclusion',()=>{
 const seller={id:'seller',bedrijfsnaam:'Voorbeeld Vastgoed BV',email:'seller@example.invalid'};
 const object={id:'object',verkoperRelatieId:'seller'};
 it('excludes seller, owner and provider IDs',()=>{
  for(const key of ['verkoperRelatieId','eigenaarRelatieId','aanbiederRelatieId']) expect(isObjectAanbiederRelatie({id:'object',[key]:seller.id},seller)).toBe(true);
 });
 it('excludes a second contact with the same explicitly recorded email',()=>{
  expect(isObjectAanbiederRelatie({...object,verkoperEmail:'SELLER@example.invalid'},{id:'other',contactEmails:['seller@example.invalid']})).toBe(true);
 });
 it('excludes an exact explicitly recorded full name',()=>{
  expect(isObjectAanbiederRelatie({id:'object',verkoperNaam:' Voorbeeld Vastgoed BV '},{...seller,id:'other'})).toBe(true);
 });
 it('does not globally exclude the seller from unrelated objects',()=>{
  expect(isObjectAanbiederRelatie({id:'other-object',verkoperRelatieId:'another'},seller)).toBe(false);
 });
 it('does not exclude similar company names by fuzzy matching',()=>{
  expect(isObjectAanbiederRelatie({id:'object',verkoperNaam:'Voorbeeld Vastgoed BV'},{id:'other',bedrijfsnaam:'Voorbeeld Vastgoed II BV'})).toBe(false);
 });
});
