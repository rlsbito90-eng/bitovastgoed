import {describe,it,expect} from 'vitest';
import {bepaalObjectAanbiederRelaties} from './objectAanbiederUitsluiting';
import {berekenObjectKandidaatReadModel,beoordeelHandmatigGeselecteerdeRelatie} from './objectCandidateReadModel';
const seller={id:'seller',bedrijfsnaam:'Verkoper BV'};
const alternate={id:'alternate',bedrijfsnaam:'Andere onderneming BV'};
const buyer={id:'buyer',bedrijfsnaam:'Koper BV'};
const obj={id:'object',verkoperRelatieId:'seller'};
const contact=(relatieId,persoonId,naam='Test Persoon',email='test@example.invalid')=>({relatieId,persoonId,naam,email});
describe('object-scoped explicit seller identity',()=>{
 it('excludes the seller and an unambiguous linked alternate company',()=>{
  expect([...bepaalObjectAanbiederRelaties(obj,[seller,alternate,buyer],[contact('seller','p1'),contact('alternate','p1'),contact('buyer','p2')])].sort()).toEqual(['alternate','seller']);
 });
 it('does not globally blacklist a person',()=>{
  expect([...bepaalObjectAanbiederRelaties({id:'another-object'},[seller,alternate,buyer],[contact('seller','p1'),contact('alternate','p1')])]).toEqual([]);
 });
 it('does not infer an identity through an ambiguous multi-contact seller',()=>{
  expect([...bepaalObjectAanbiederRelaties(obj,[seller,alternate],[contact('seller','p1'),contact('seller','p2'),contact('alternate','p1')])]).toEqual(['seller']);
 });
 it('can resolve a seller through the exact recorded contact email',()=>{
  expect([...bepaalObjectAanbiederRelaties({...obj,contactEmail:'a@example.invalid'},[seller,alternate],[contact('seller','p1','First Person','a@example.invalid'),contact('seller','p2','Other Person','b@example.invalid'),contact('alternate','p1','First Person','new@example.invalid')])].sort()).toEqual(['alternate','seller']);
 });
 it('does not exclude a multi-contact alternate company solely through a shared person',()=>{
  expect([...bepaalObjectAanbiederRelaties(obj,[seller,alternate],[contact('seller','p1'),contact('alternate','p1'),contact('alternate','p2')])]).toEqual(['seller']);
 });
 it('does not infer identity from equal contact names with distinct person IDs',()=>{
  expect([...bepaalObjectAanbiederRelaties(obj,[seller,alternate],[contact('seller','p1'),contact('alternate','p2')])]).toEqual(['seller']);
 });
 it('honors explicit seller IDs even when the owner record is absent',()=>{
  expect([...bepaalObjectAanbiederRelaties(obj,[alternate],[])]).toEqual(['seller']);
 });
 it('does not offer an excluded alternate in automatic or manual assessment',()=>{
  const input={object:{...obj,status:'beschikbaar',type:'residentieel',plaats:'Amsterdam',vraagprijs:300000},relaties:[{...alternate,commercialRoles:['koper'],assetClasses:['residentieel'],regio:['Amsterdam']}],zoekprofielen:[],reedsGekoppeld:new Set(),besluiten:{},excludedSellerRelations:new Set(['alternate'])};
  expect(berekenObjectKandidaatReadModel(input,new Map())).toEqual([]);
  expect(beoordeelHandmatigGeselecteerdeRelatie(input,new Map(),'alternate').beoordeling).toBeNull();
 });
});
